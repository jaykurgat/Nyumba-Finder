import { createHash } from 'node:crypto';
import sharp from 'sharp';

const MAX_PIXELS = 40_000_000;
const MAX_DISTANCE = 7;

export type ImageFingerprint = { exactHash: string; perceptualHash: string };

/** Perceptual hash after EXIF orientation and normalization; stable across resize/re-encode and moderate image changes. */
export async function fingerprintPropertyImage(input: Uint8Array): Promise<ImageFingerprint> {
  const bytes = Buffer.from(input);
  const exactHash = createHash('sha256').update(bytes).digest('hex');
  const { data, info } = await sharp(bytes, { limitInputPixels: MAX_PIXELS, failOn: 'error' })
    .rotate().resize(32, 32, { fit: 'fill' }).greyscale().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== 32 || info.height !== 32 || data.length !== 1024) throw new Error('Could not analyze this image.');
  const coefficients: number[] = [];
  for (let v = 0; v < 8; v++) for (let u = 0; u < 8; u++) {
    let total = 0;
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      total += data[y * 32 + x] * Math.cos(((2 * x + 1) * u * Math.PI) / 64) * Math.cos(((2 * y + 1) * v * Math.PI) / 64);
    }
    coefficients.push(total);
  }
  const sorted = coefficients.slice(1).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  let bits = BigInt(0);
  coefficients.forEach((coefficient, index) => { if (coefficient > median) bits |= BigInt(1) << BigInt(index); });
  return { exactHash, perceptualHash: bits.toString(16).padStart(16, '0') };
}

function hammingDistance(left: string, right: string) {
  try {
    let value = BigInt(`0x${left}`) ^ BigInt(`0x${right}`);
    let count = 0;
    while (value) { count++; value &= value - BigInt(1); }
    return count;
  } catch { return 64; }
}

export function imageFingerprintSimilarity(left: ImageFingerprint, right: ImageFingerprint) {
  const distance = left.exactHash === right.exactHash ? 0 : hammingDistance(left.perceptualHash, right.perceptualHash);
  return distance <= MAX_DISTANCE ? Math.round((1 - distance / 64) * 100) : null;
}
