const { createHash } = require('node:crypto');
const sharp = require('sharp');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();
let importedUpdated = 0;
let propertyUpdated = 0;
let skipped = 0;

async function fingerprintPropertyImage(input) {
  const bytes = Buffer.from(input);
  const exactHash = createHash('sha256').update(bytes).digest('hex');
  const { data, info } = await sharp(bytes, { limitInputPixels: 40_000_000, failOn: 'error' })
    .rotate().resize(32, 32, { fit: 'fill' }).greyscale().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== 32 || info.height !== 32 || data.length !== 1024) throw new Error('Invalid image dimensions.');
  const coefficients = [];
  for (let v = 0; v < 8; v++) for (let u = 0; u < 8; u++) {
    let total = 0;
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      total += data[y * 32 + x] * Math.cos(((2 * x + 1) * u * Math.PI) / 64) * Math.cos(((2 * y + 1) * v * Math.PI) / 64);
    }
    coefficients.push(total);
  }
  const sorted = coefficients.slice(1).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  let bits = 0n;
  coefficients.forEach((coefficient, index) => { if (coefficient > median) bits |= 1n << BigInt(index); });
  return { exactHash, perceptualHash: bits.toString(16).padStart(16, '0') };
}

async function main() {
try {
  let afterId = '00000000-0000-0000-0000-000000000000';
  while (true) {
    const rows = await prisma.importedListingImage.findMany({ where: { perceptualHash: null, id: { gt: afterId } }, orderBy: { id: 'asc' }, take: 100, select: { id: true, data: true } });
    if (!rows.length) break;
    afterId = rows.at(-1).id;
    for (const image of rows) {
      try { await prisma.importedListingImage.update({ where: { id: image.id }, data: await fingerprintPropertyImage(image.data) }); importedUpdated++; }
      catch { skipped++; }
    }
  }

  afterId = '00000000-0000-0000-0000-000000000000';
  while (true) {
    const rows = await prisma.propertyImage.findMany({ where: { perceptualHash: null, OR: [{ url: { not: null } }, { data: { not: null } }], id: { gt: afterId } }, orderBy: { id: 'asc' }, take: 50, select: { id: true, url: true, data: true } });
    if (!rows.length) break;
    afterId = rows.at(-1).id;
    for (const image of rows) {
      try {
        let bytes = image.data ? new Uint8Array(image.data) : null;
        if (!bytes && image.url) {
          const url = new URL(image.url);
          if (!(url.hostname.endsWith('.public.blob.vercel-storage.com') || url.hostname.endsWith('.blob.vercel-storage.com'))) { skipped++; continue; }
          const response = await fetch(url, { signal: AbortSignal.timeout(12_000) });
          const length = Number(response.headers.get('content-length') || 0);
          if (!response.ok || length > 5 * 1024 * 1024) { skipped++; continue; }
          const buffer = await response.arrayBuffer();
          if (!buffer.byteLength || buffer.byteLength > 5 * 1024 * 1024) { skipped++; continue; }
          bytes = new Uint8Array(buffer);
        }
        if (!bytes) { skipped++; continue; }
        await prisma.propertyImage.update({ where: { id: image.id }, data: await fingerprintPropertyImage(bytes) });
        propertyUpdated++;
      } catch { skipped++; }
    }
  }
  console.log(JSON.stringify({ importedUpdated, propertyUpdated, skipped }));
} finally {
  await prisma.$disconnect();
}
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
