import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { requireAdmin } from '@/lib/require-admin';
import { earlyPublishReadiness, reviewChecklist } from '@/lib/imports/review-checklist';
import { isLikelyDuplicateProperty } from '@/lib/imports/duplicates';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const clean = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const kindsForReview = ['PROPERTY', 'LOGO', 'BANNER', 'UNRELATED'];
const int = (value: unknown, fallback: number, min: number, max: number) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.min(max, Math.max(min, Math.trunc(parsed))) : fallback;
};

export async function GET() {
  try {
    await requireAdmin();
    const [sources, listings, scans] = await Promise.all([
      prisma.importSource.findMany({ orderBy: { name: 'asc' } }),
      prisma.externalListing.findMany({
        where: { status: { in: ['PENDING_REVIEW', 'POSSIBLE_DUPLICATE'] } },
        include: { source: { select: { name: true, baseUrl: true, redisplayAllowed: true } }, reviewImages: { select: { id: true, kind: true, reusePermitted: true, position: true, mimeType: true, sourceUrl: true }, orderBy: { position: 'asc' } } },
        orderBy: { updatedAt: 'desc' },
        take: 100,
      }),
      prisma.importScan.findMany({ include: { source: { select: { name: true } }, items: { select: { id: true, url: true, status: true, attempts: true, error: true, updatedAt: true }, orderBy: { createdAt: 'asc' } } }, orderBy: { createdAt: 'desc' }, take: 10 }),
    ]);
    return NextResponse.json({ sources, listings, scans });
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED_ADMIN') return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    console.error('AI_IMPORTER_GET', error);
    return NextResponse.json({ message: 'Unable to load the AI importer.' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    await requireAdmin();
    const body = await request.json().catch(() => ({}));
    const action = clean(body.action);

    if (action === 'save-source') {
      const name = clean(body.name);
      const baseUrl = clean(body.baseUrl);
      const listingUrl = clean(body.listingUrl);
      if (!name || !baseUrl || !listingUrl) return NextResponse.json({ message: 'Source name, website URL and listing/search URL are required.' }, { status: 400 });
      let base: URL; let listing: URL;
      try { base = new URL(baseUrl); listing = new URL(listingUrl); } catch { return NextResponse.json({ message: 'Enter valid source URLs.' }, { status: 400 }); }
      if (base.protocol !== 'https:' || listing.protocol !== 'https:' || base.hostname !== listing.hostname) return NextResponse.json({ message: 'Use HTTPS URLs from the same website.' }, { status: 400 });
      const source = await prisma.importSource.upsert({
        where: { name },
        update: {
          baseUrl: base.origin, listingUrl: listing.toString(),
          listingPatterns: Array.isArray(body.listingPatterns) ? body.listingPatterns.filter((v: unknown) => typeof v === 'string').slice(0, 20) : [],
          maxPages: int(body.maxPages, 1, 1, 5),
          requestDelayMs: int(body.requestDelayMs, 1500, 1000, 10000),
          enabled: body.enabled === true,
          accessApproved: body.accessApproved === true,
          accessMethod: clean(body.accessMethod) || 'AUTHORIZED_WEB',
          redisplayAllowed: body.redisplayAllowed === true,
        },
        create: {
          name, baseUrl: base.origin, listingUrl: listing.toString(),
          listingPatterns: Array.isArray(body.listingPatterns) ? body.listingPatterns.filter((v: unknown) => typeof v === 'string').slice(0, 20) : [],
          maxPages: int(body.maxPages, 1, 1, 5),
          requestDelayMs: int(body.requestDelayMs, 1500, 1000, 10000),
          enabled: body.enabled === true,
          accessApproved: body.accessApproved === true,
          accessMethod: clean(body.accessMethod) || 'AUTHORIZED_WEB',
          redisplayAllowed: body.redisplayAllowed === true,
        },
      });
      return NextResponse.json({ source });
    }

    if (action === 'start-scan') {
      if (!process.env.GOOGLE_GENAI_API_KEY) return NextResponse.json({ message: 'AI extraction is not configured. Add GOOGLE_GENAI_API_KEY to Vercel and redeploy.' }, { status: 503 });
      const name = clean(body.name);
      if (!name) return NextResponse.json({ message: 'Select a source to scan.' }, { status: 400 });
      const source = await prisma.importSource.findUnique({ where: { name } });
      if (!source) return NextResponse.json({ message: 'Import source not found.' }, { status: 404 });
      if (!source.enabled || !source.accessApproved) return NextResponse.json({ message: 'This source is disabled or not approved for automated access.' }, { status: 403 });
      if (!source.listingPatterns.length) return NextResponse.json({ message: 'Add at least one listing URL pattern before scanning. This prevents navigation and unrelated pages from entering the import queue.' }, { status: 422 });
      const { discoverListingUrls } = await import('@/lib/imports/scraper');
      const urls = await discoverListingUrls(source.listingUrl || source.baseUrl, {
        maxListings: Math.max(1, Math.min(source.maxPages * 100, 500)),
        maxPages: source.maxPages,
        paginationParam: source.paginationParam || 'page',
        listingPatterns: source.listingPatterns,
      });
      if (!urls.length) return NextResponse.json({ message: 'No candidate listing URLs were discovered. Check the listings page and URL patterns.' }, { status: 422 });
      const scan = await prisma.importScan.create({
        data: {
          sourceId: source.id,
          status: 'PROCESSING',
          discovered: urls.length,
          items: { create: urls.map(url => ({ url })) },
        },
      });
      await prisma.importSource.update({ where: { id: source.id }, data: { lastRunAt: new Date(), lastError: null } });
      return NextResponse.json({ scan }, { status: 202 });
    }

    if (action === 'run-source') {
      return NextResponse.json({ message: 'The synchronous scan has been replaced. Start a resumable scan instead.' }, { status: 410 });
    }

    return NextResponse.json({ message: 'Unsupported importer action.' }, { status: 400 });
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED_ADMIN') return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    console.error('AI_IMPORTER_POST', error);
    return NextResponse.json({ message: error instanceof Error ? error.message : 'Importer action failed.' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    await requireAdmin();
    const body = await request.json().catch(() => ({}));
    const id = clean(body.id);
    const action = clean(body.action);

    if (action === 'update-source') {
      if (!id) return NextResponse.json({ message: 'Source ID is required.' }, { status: 400 });
      const name = clean(body.name);
      const baseUrl = clean(body.baseUrl);
      const listingUrl = clean(body.listingUrl);
      if (!name || !baseUrl || !listingUrl) return NextResponse.json({ message: 'Source name, website URL and listing/search URL are required.' }, { status: 400 });
      let base: URL; let listing: URL;
      try { base = new URL(baseUrl); listing = new URL(listingUrl); } catch { return NextResponse.json({ message: 'Enter valid source URLs.' }, { status: 400 }); }
      if (base.protocol !== 'https:' || listing.protocol !== 'https:' || base.hostname !== listing.hostname) return NextResponse.json({ message: 'Use HTTPS URLs from the same website.' }, { status: 400 });
      const existing = await prisma.importSource.findUnique({ where: { id } });
      if (!existing) return NextResponse.json({ message: 'Source not found.' }, { status: 404 });
      const duplicate = await prisma.importSource.findFirst({ where: { name, NOT: { id } } });
      if (duplicate) return NextResponse.json({ message: 'Another source already uses that name.' }, { status: 409 });
      const source = await prisma.importSource.update({
        where: { id },
        data: {
          name, baseUrl: base.origin, listingUrl: listing.toString(),
          listingPatterns: Array.isArray(body.listingPatterns) ? body.listingPatterns.filter((v: unknown) => typeof v === 'string').slice(0, 20) : [],
          maxPages: int(body.maxPages, 1, 1, 5),
          requestDelayMs: int(body.requestDelayMs, 1500, 1000, 10000),
          enabled: body.enabled === true,
          accessApproved: body.accessApproved === true,
          accessMethod: clean(body.accessMethod) || 'AUTHORIZED_WEB',
          redisplayAllowed: body.redisplayAllowed === true,
        },
      });
      return NextResponse.json({ source });
    }

    if (action === 'edit-listing') {
      if (!id) return NextResponse.json({ message: 'Listing ID is required.' }, { status: 400 });
      const title = clean(body.title);
      const description = clean(body.description);
      const location = clean(body.location);
      const locationNodeId = clean(body.locationNodeId);
      const propertyType = clean(body.propertyType);
      const price = body.price == null || body.price === '' ? null : Number(body.price);
      const propertyCategory = ['RESIDENTIAL', 'COMMERCIAL', 'LAND'].includes(body.propertyCategory) ? body.propertyCategory : null;
      const listingType = ['FOR_SALE', 'FOR_RENT'].includes(body.listingType) ? body.listingType : null;
      const pricePeriod = ['ONE_TIME', 'MONTH', 'WEEK', 'DAY'].includes(body.pricePeriod) ? body.pricePeriod : null;
      const currency = clean(body.currency).slice(0, 12);
      const bedrooms = body.bedrooms == null || body.bedrooms === '' ? null : Number(body.bedrooms);
      const bathrooms = body.bathrooms == null || body.bathrooms === '' ? null : Number(body.bathrooms);
      const sizeSqm = body.sizeSqm == null || body.sizeSqm === '' ? null : Number(body.sizeSqm);
      const amenities: string[] = Array.isArray(body.amenities) ? Array.from(new Set<string>(body.amenities.filter((value: unknown): value is string => typeof value === 'string').map((value: string) => value.trim()).filter(Boolean))).slice(0, 60) : [];
      if (!title || !propertyType) return NextResponse.json({ message: 'A title and property type are required.' }, { status: 400 });
      if (!locationNodeId) return NextResponse.json({ message: 'Choose a mapped Nyumba-Finder location. Use Nairobi for the general location when the source is not specific.' }, { status: 400 });
      const mappedLocation = await prisma.locationNode.findFirst({ where: { id: locationNodeId, searchable: true }, select: { id: true, name: true, countyId: true, latitude: true, longitude: true, parent: { select: { name: true } }, county: { select: { name: true } } } });
      if (!mappedLocation) return NextResponse.json({ message: 'Choose a location from the Nyumba-Finder suggestions.' }, { status: 400 });
      const mappedLabel = mappedLocation.parent?.name && mappedLocation.parent.name !== mappedLocation.name ? `${mappedLocation.name}, ${mappedLocation.parent.name}` : mappedLocation.name;
      if (price !== null && (!Number.isFinite(price) || price <= 0)) return NextResponse.json({ message: 'Enter a valid positive price or leave it blank.' }, { status: 400 });
      if (price !== null && currency && !/^(KES|KSh)$/i.test(currency)) return NextResponse.json({ message: 'Only KES prices can be published through the existing property form. Keep the price blank until it is verified in KES.' }, { status: 400 });
      if (!propertyCategory || !listingType || !pricePeriod) return NextResponse.json({ message: 'Choose a supported category, listing type and price period.' }, { status: 400 });
      if ([bedrooms, bathrooms].some(value => value !== null && (!Number.isInteger(value) || value < 0 || value > 100)) || (sizeSqm !== null && (!Number.isFinite(sizeSqm) || sizeSqm <= 0))) return NextResponse.json({ message: 'Check the bedroom, bathroom and area values.' }, { status: 400 });
      const existing = await prisma.externalListing.findUnique({ where: { id }, select: { id: true, rawData: true } });
      if (!existing) return NextResponse.json({ message: 'Imported listing not found.' }, { status: 404 });
      const rawData = existing.rawData && typeof existing.rawData === 'object' && !Array.isArray(existing.rawData) ? existing.rawData as Record<string, unknown> : {};
      const quick = rawData.quickImport && typeof rawData.quickImport === 'object' && !Array.isArray(rawData.quickImport) ? rawData.quickImport as Record<string, unknown> : {};
      await prisma.externalListing.update({
        where: { id },
        data: { title, description, location: mappedLabel, latitude: mappedLocation.latitude, longitude: mappedLocation.longitude, propertyType, price, bedrooms, bathrooms, sizeSqm, amenities,
          rawData: { ...rawData, quickImport: { ...quick, propertyCategory, listingType, pricePeriod, currency: currency || 'KES', locationNodeId: mappedLocation.id, locationCountyId: mappedLocation.countyId, locationAccuracy: 'ADMIN_SELECTED_LOCATION' }, adminCorrections: { updatedAt: new Date().toISOString() } } as any },
      });
      return NextResponse.json({ message: 'Listing corrections saved.' });
    }

    if (action === 'mark-distinct') {
      if (!id) return NextResponse.json({ message: 'Listing ID is required.' }, { status: 400 });
      const external = await prisma.externalListing.findUnique({ where: { id }, select: { id: true, status: true, rawData: true } });
      if (!external) return NextResponse.json({ message: 'Imported listing not found.' }, { status: 404 });
      if (external.status !== 'POSSIBLE_DUPLICATE') return NextResponse.json({ message: 'This listing is not awaiting duplicate review.' }, { status: 409 });
      const raw = external.rawData && typeof external.rawData === 'object' && !Array.isArray(external.rawData) ? external.rawData as Record<string, any> : {};
      const quick = raw.quickImport && typeof raw.quickImport === 'object' ? raw.quickImport : {};
      if (!Array.isArray(quick.duplicateReview?.candidates) || quick.duplicateReview.candidates.length === 0) return NextResponse.json({ message: 'No candidate comparison is recorded for this listing.' }, { status: 409 });
      await prisma.externalListing.update({ where: { id }, data: { status: 'PENDING_REVIEW', rawData: { ...raw, quickImport: { ...quick, duplicateReview: { ...quick.duplicateReview, distinctConfirmed: true, distinctConfirmedAt: new Date().toISOString() } } } as any } });
      await prisma.auditLog.create({ data: { action: 'AI_IMPORT_DUPLICATE_MARKED_DISTINCT', entityType: 'ExternalListing', entityId: id, details: { candidateIds: quick.duplicateReview.candidates.map((candidate: any) => candidate.id) } } });
      return NextResponse.json({ message: 'Marked as distinct after administrator review. It remains private until approved.' });
    }

    if (action === 'complete-listing') {
      if (!id) return NextResponse.json({ message: 'Listing ID is required.' }, { status: 400 });
      const external = await prisma.externalListing.findUnique({ where: { id } });
      if (!external) return NextResponse.json({ message: 'Imported listing not found.' }, { status: 404 });
      const previous = external.rawData && typeof external.rawData === 'object' && !Array.isArray(external.rawData) ? external.rawData as Record<string, any> : {};
      const quick = previous.quickImport && typeof previous.quickImport === 'object' ? previous.quickImport : {};
      const sourceUrl = clean(body.sourceUrl);
      if (sourceUrl) {
        let parsed: URL;
        try { parsed = new URL(sourceUrl); } catch { return NextResponse.json({ message: 'Enter a valid HTTPS source URL.' }, { status: 400 }); }
        if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return NextResponse.json({ message: 'Use a public HTTPS source URL.' }, { status: 400 });
      }
      const imageAssets = Array.isArray(body.imageAssets) ? body.imageAssets.slice(0, 20).map((asset: any) => ({ ...(typeof asset?.id === 'string' ? { id: asset.id } : {}), url: clean(asset?.url), sourceUrl: clean(asset?.sourceUrl), kind: clean(asset?.kind), permission: asset?.permission === true })).filter((asset: any) => asset.url) : quick.imageAssets ?? [];
      const requestedImages = Array.isArray(body.imageAssets) ? body.imageAssets.slice(0, 20) : [];
      const reviewImageIds = requestedImages.filter((asset: any) => typeof asset?.id === 'string').map((asset: any) => asset.id);
      if (reviewImageIds.length) {
        const ownedImages = await prisma.importedListingImage.findMany({ where: { id: { in: reviewImageIds }, externalListingId: id }, select: { id: true } });
        if (ownedImages.length !== reviewImageIds.length) return NextResponse.json({ message: 'One or more selected images do not belong to this listing.' }, { status: 400 });
      }
      await Promise.all(requestedImages.filter((asset: any) => typeof asset?.id === 'string').map((asset: any, position: number) => prisma.importedListingImage.update({
        where: { id: asset.id }, data: { kind: kindsForReview.includes(asset.kind) ? asset.kind : 'UNRELATED', reusePermitted: asset.permission === true, position },
      })));
      const manualSourceException = body.manualSourceException === true;
      const imageReusePermission = body.imageReusePermission === true;
      await prisma.externalListing.update({ where: { id }, data: {
        ...(sourceUrl ? { sourceUrl } : {}),
        imageUrls: requestedImages.filter((asset: any) => !asset.id && asset.kind === 'PROPERTY' && asset.permission && /^https:\/\//i.test(asset.url || '')).map((asset: any) => asset.url),
        rawData: { ...previous, quickImport: { ...quick, imageAssets, imageReusePermission, manualSourceException, administratorVerified: body.administratorVerified === true, duplicateChecked: body.duplicateChecked === true } } as any,
      } });
      return NextResponse.json({ message: 'Review checklist saved.' });
    }

    if (!id || !['approve', 'reject'].includes(action)) return NextResponse.json({ message: 'Invalid review action.' }, { status: 400 });

    const external = await prisma.externalListing.findUnique({
      where: { id },
      include: { source: true, reviewImages: { orderBy: { position: 'asc' } } },
    });
    if (!external) return NextResponse.json({ message: 'Imported listing not found.' }, { status: 404 });
    if (action === 'reject') {
      await prisma.externalListing.update({ where: { id }, data: { status: 'REJECTED' } });
      return NextResponse.json({ message: 'Imported listing rejected.' });
    }
    if (external.status === 'POSSIBLE_DUPLICATE') return NextResponse.json({ message: 'Review the possible duplicate against the existing property before importing it.' }, { status: 409 });
    const review = external.rawData && typeof external.rawData === 'object' ? (external.rawData as any).quickImport ?? {} : {};
    const checklist = reviewChecklist({ ...external, manualSourceException: review.manualSourceException, images: [
      ...(external.reviewImages ?? []).map(image => ({ id: image.id, kind: image.kind as 'PROPERTY' | 'LOGO' | 'BANNER' | 'UNRELATED', permission: image.reusePermitted })),
      ...(Array.isArray(review.imageAssets) ? review.imageAssets.filter((image: any) => image.url) : external.source.redisplayAllowed ? external.imageUrls.map(url => ({ url, kind: 'PROPERTY' as const, permission: true })) : []),
    ], duplicateChecked: review.duplicateChecked, administratorVerified: review.administratorVerified });
    const publishReadiness = earlyPublishReadiness({ ...external, possibleDuplicate: external.status === 'POSSIBLE_DUPLICATE' });
    if (!publishReadiness.complete) return NextResponse.json({ message: 'A title, valid price and location are needed before publishing. Possible duplicates must be resolved first.', checks: publishReadiness.checks }, { status: 400 });
    if (external.price == null || !external.location?.trim()) return NextResponse.json({ message: 'A valid price and location are required before publishing.' }, { status: 400 });
    const publishPrice = external.price;

    const candidates = await prisma.property.findMany({
      where: { status: { in: ['ACTIVE', 'EXPIRED', 'SUSPENDED'] }, price: { gte: publishPrice * 0.95, lte: publishPrice * 1.05 }, ...(external.bedrooms != null ? { bedrooms: external.bedrooms } : {}) },
      select: { title: true, location: true, price: true, bedrooms: true }, take: 100,
    });
    if (review.duplicateReview?.distinctConfirmed !== true && candidates.some(candidate => isLikelyDuplicateProperty(candidate, external))) return NextResponse.json({ message: 'A matching property exists. Resolve the possible duplicate before approval.' }, { status: 409 });

    const locationText = external.location.trim();
    const quickMapping = (external.rawData as any)?.quickImport ?? {};
    const locationNodeId = typeof quickMapping.locationNodeId === 'string' ? quickMapping.locationNodeId : null;
    const locationNode = (locationNodeId ? await prisma.locationNode.findFirst({ where: { id: locationNodeId, searchable: true }, orderBy: { searchPriority: 'desc' } }) : null) ?? await prisma.locationNode.findFirst({
      where: { searchable: true, OR: [
        { name: { contains: locationText, mode: 'insensitive' } },
        { aliases: { some: { alias: { contains: locationText, mode: 'insensitive' } } } },
      ] },
      orderBy: [{ searchPriority: 'desc' }, { level: 'asc' }],
    });
    const normalizedType = (external.propertyType || '').toLowerCase();
    const propertyCategory = ['RESIDENTIAL', 'COMMERCIAL', 'LAND'].includes(quickMapping.propertyCategory)
      ? quickMapping.propertyCategory : 'RESIDENTIAL';
    const propertyType = propertyCategory === 'LAND' ? 'Land'
      : propertyCategory === 'COMMERCIAL'
        ? (['Office Space', 'Retail Shop', 'Showroom', 'Warehouse', 'Industrial Space', 'Co-working Space', 'Business Premises'].includes(external.propertyType || '') ? external.propertyType! : 'Business Premises')
        : /apartment|flat/.test(normalizedType) ? 'Apartment'
        : /villa/.test(normalizedType) ? 'Villa'
        : /maisonette/.test(normalizedType) ? 'Maisonette'
        : /townhouse|town house/.test(normalizedType) ? 'Townhouse'
        : /bungalow/.test(normalizedType) ? 'Bungalow'
        : /bedsitter|studio/.test(normalizedType) ? 'Bedsitter'
        : /single room/.test(normalizedType) ? 'Single Room'
        : /shared/.test(normalizedType) ? 'Shared accommodation'
        : 'House';
    const listingType = quickMapping.listingType === 'FOR_RENT' ? 'FOR_RENT' : 'FOR_SALE';
    const pricePeriod = ['ONE_TIME', 'MONTH', 'WEEK', 'DAY'].includes(quickMapping.pricePeriod)
      ? quickMapping.pricePeriod : (listingType === 'FOR_SALE' ? 'ONE_TIME' : 'MONTH');
    const property = await prisma.property.create({
      data: {
        title: external.title,
        description: external.description || '',
        location: locationText,
        price: publishPrice,
        listingType,
        pricePeriod,
        bedrooms: propertyCategory === 'LAND' ? 0 : Math.max(0, Math.trunc(external.bedrooms ?? 0)),
        bathrooms: Math.max(1, Math.trunc(external.bathrooms ?? 1)),
        sizeSqm: external.sizeSqm,
        amenities: external.amenities,
        images: external.imageUrls,
        propertyImages: external.reviewImages.filter(image => image.kind === 'PROPERTY' && image.reusePermitted).length ? {
          create: external.reviewImages.filter(image => image.kind === 'PROPERTY' && image.reusePermitted).map(image => ({ data: image.data, mimeType: image.mimeType, exactHash: image.exactHash, perceptualHash: image.perceptualHash })),
        } : undefined,
        propertyCategory,
        propertyType,
        status: 'ACTIVE',
        countyId: locationNode?.countyId ?? null,
        locationNodeId: locationNode?.id ?? null,
        latitude: external.latitude ?? locationNode?.latitude ?? null,
        longitude: external.longitude ?? locationNode?.longitude ?? null,
        locationSource: 'EXTERNAL_IMPORT',
        locationAccuracy: external.latitude != null && external.longitude != null ? 'SOURCE_PROPERTY_PIN' : 'SOURCE_LOCATION',
      },
    });
    await prisma.externalListing.update({ where: { id }, data: { status: 'IMPORTED', importedAt: new Date(), propertyId: property.id } });
    const incompleteChecks = checklist.checks.filter(check => !check.complete).map(check => check.label);
    await prisma.auditLog.create({ data: { action: 'AI_IMPORTED_PROPERTY_APPROVED', entityType: 'Property', entityId: property.id, details: { externalListingId: id, sourceId: external.sourceId, sourceUrl: external.sourceUrl, aiAssisted: true, publishedBeforeReviewCompletion: incompleteChecks.length > 0, remainingReviewChecks: incompleteChecks } } });
    return NextResponse.json({ message: incompleteChecks.length ? 'Listing published. You can continue adding details and permitted photos from the property page.' : 'Listing approved and published.', propertyId: property.id, remainingReviewChecks: incompleteChecks });
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED_ADMIN') return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    console.error('AI_IMPORTER_REVIEW', error);
    return NextResponse.json({ message: error instanceof Error ? error.message : 'Unable to review imported listing.' }, { status: 500 });
  }
}


export async function DELETE(request: NextRequest) {
  try {
    await requireAdmin();
    const id = clean(new URL(request.url).searchParams.get('id'));
    if (!id) return NextResponse.json({ message: 'Source ID is required.' }, { status: 400 });
    const source = await prisma.importSource.findUnique({ where: { id }, include: { _count: { select: { listings: true } } } });
    if (!source) return NextResponse.json({ message: 'Source not found.' }, { status: 404 });
    if (source._count.listings > 0) {
      return NextResponse.json({ message: 'This source has import history. Disable it instead of deleting it so listing and audit history are preserved.' }, { status: 409 });
    }
    await prisma.importSource.delete({ where: { id } });
    return NextResponse.json({ message: 'Source removed.' });
  } catch (error) {
    if (error instanceof Error && error.message === 'UNAUTHORIZED_ADMIN') return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
    console.error('AI_IMPORTER_DELETE_SOURCE', error);
    return NextResponse.json({ message: 'Unable to remove source.' }, { status: 500 });
  }
}
