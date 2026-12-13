import { prisma } from '@/lib/prisma';
import { imageFingerprintSimilarity, type ImageFingerprint } from './image-fingerprint';
export { fingerprintPropertyImage, imageFingerprintSimilarity } from './image-fingerprint';
export type { ImageFingerprint } from './image-fingerprint';

export type ImageDuplicate = {
  id: string; kind: 'PROPERTY' | 'PENDING_IMPORT'; title: string;
  location: string; status: string; similarity: number;
};

/** Looks across public properties and pending importer photos; callers can exclude the property being edited. */
export async function findPropertyImageDuplicates(
  fingerprint: ImageFingerprint,
  options: { excludePropertyId?: string; excludeImportedListingId?: string; includePendingImports?: boolean } = {},
): Promise<ImageDuplicate[]> {
  return findPropertyImageDuplicatesForSet([fingerprint], options);
}

export async function findPropertyImageDuplicatesForSet(
  fingerprints: ImageFingerprint[],
  options: { excludePropertyId?: string; excludeImportedListingId?: string; includePendingImports?: boolean } = {},
): Promise<ImageDuplicate[]> {
  if (!fingerprints.length) return [];
  const [propertyImages, importedImages] = await Promise.all([
    prisma.propertyImage.findMany({
      where: { perceptualHash: { not: null }, property: { status: 'ACTIVE' }, ...(options.excludePropertyId ? { propertyId: { not: options.excludePropertyId } } : {}) },
      select: { id: true, exactHash: true, perceptualHash: true, property: { select: { id: true, title: true, location: true, status: true } } },
      take: 20_000,
    }),
    options.includePendingImports ? prisma.importedListingImage.findMany({
      where: { kind: 'PROPERTY', perceptualHash: { not: null }, listing: { status: { in: ['PENDING_REVIEW', 'POSSIBLE_DUPLICATE'] } }, ...(options.excludeImportedListingId ? { externalListingId: { not: options.excludeImportedListingId } } : {}) },
      select: { id: true, exactHash: true, perceptualHash: true, listing: { select: { id: true, title: true, location: true, status: true } } },
      take: 10_000,
    }) : Promise.resolve([]),
  ]);
  const matches: ImageDuplicate[] = [];
  for (const image of propertyImages) {
    const similarity = Math.max(...fingerprints.map(fingerprint => imageFingerprintSimilarity({ exactHash: image.exactHash!, perceptualHash: image.perceptualHash! }, fingerprint) ?? -1));
    if (similarity >= 0) matches.push({ id: image.property.id, kind: 'PROPERTY', title: image.property.title, location: image.property.location, status: image.property.status, similarity });
  }
  for (const image of importedImages) {
    const similarity = Math.max(...fingerprints.map(fingerprint => imageFingerprintSimilarity({ exactHash: image.exactHash!, perceptualHash: image.perceptualHash! }, fingerprint) ?? -1));
    if (similarity >= 0) matches.push({ id: image.listing.id, kind: 'PENDING_IMPORT', title: image.listing.title, location: image.listing.location ?? '', status: image.listing.status, similarity });
  }
  const unique = new Map<string, ImageDuplicate>();
  for (const match of matches) {
    const key = `${match.kind}:${match.id}`;
    if (!unique.has(key) || unique.get(key)!.similarity < match.similarity) unique.set(key, match);
  }
  return [...unique.values()].sort((a, b) => b.similarity - a.similarity).slice(0, 8);
}
