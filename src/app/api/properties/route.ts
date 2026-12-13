import { type NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import type { Property } from '@/types/property';
import type { Prisma } from '@prisma/client';
import { distanceKm, locationRelevanceScore, resolveLocationContext } from '@/lib/location-relevance';
import { getCurrentUser } from '@/lib/user-auth';
import { isAdminSession } from '@/lib/admin-auth';
import { isSupportedImage } from '@/lib/security';
import { storePropertyImage } from '@/lib/property-image-storage';
import { findPropertyImageDuplicatesForSet, fingerprintPropertyImage, imageFingerprintSimilarity, type ImageFingerprint } from '@/lib/image-duplicates';

const getString = (value: unknown, defaultValue = '') =>
  typeof value === 'string' ? value : defaultValue;
const getOptionalString = (value: unknown) =>
  typeof value === 'string' && value.trim() !== '' ? value : undefined;
const getNumber = (value: unknown, defaultValue = 0) => {
  const num = Number(value);
  return Number.isNaN(num) ? defaultValue : num;
};
const getOptionalNumber = (value: unknown) => {
  if (value === undefined || value === null || String(value).trim() === '') return undefined;
  const num = Number(value);
  return Number.isNaN(num) ? undefined : num;
};
const getStringArray = (value: unknown): string[] =>
  Array.isArray(value) && value.every(item => typeof item === 'string') ? value : [];

const toProperty = (data: {
  id: string; title: string; description: string; location: string; price: number;
  images: string[]; bedrooms: number; bathrooms: number; sizeSqm: number | null;
  amenities: string[]; phoneNumber: string | null; latitude: number | null; longitude: number | null;
}): Property => ({
  id: data.id,
  title: data.title,
  description: data.description,
  location: data.location,
  locationNodeId: (data as any).locationNodeId ?? undefined,
  countyId: (data as any).countyId ?? undefined,
  locationSource: (data as any).locationSource ?? undefined,
  locationAccuracy: (data as any).locationAccuracy ?? undefined,
  price: data.price,
  listingType: (data as any).listingType ?? "FOR_RENT",
  pricePeriod: (data as any).pricePeriod ?? "MONTH",
  shortStayMinNights: (data as any).shortStayMinNights ?? undefined,
  shortStayMaxNights: (data as any).shortStayMaxNights ?? undefined,
  cleaningFee: (data as any).cleaningFee ?? undefined,
  securityDeposit: (data as any).securityDeposit ?? undefined,
  maxGuests: (data as any).maxGuests ?? undefined,
  images: data.images,
  videos: (data as any).videos ?? [],
  bedrooms: data.bedrooms,
  bathrooms: data.bathrooms,
  area: data.sizeSqm ?? undefined,
  amenities: data.amenities,
  phoneNumber: data.phoneNumber ?? undefined,
  availability: (data as any).availability ?? "AVAILABLE",
  latitude: data.latitude ?? undefined,
  longitude: data.longitude ?? undefined,
});

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const requestedIds = [...new Set((searchParams.get('ids') || '').split(',').map((id) => id.trim()).filter(Boolean))].slice(0, 4);
    const north = getOptionalNumber(searchParams.get('north'));
    const south = getOptionalNumber(searchParams.get('south'));
    const east = getOptionalNumber(searchParams.get('east'));
    const west = getOptionalNumber(searchParams.get('west'));
    const hasViewportBounds = north !== undefined && south !== undefined && east !== undefined && west !== undefined && north >= south && east >= west;
    const generalQueryTerm = searchParams.get('q')?.trim().toLowerCase();
    const propertyTypeQuery = searchParams.get('propertyType')?.trim();
    const propertyCategoryQuery = searchParams.get('propertyCategory')?.trim().toUpperCase();
    const listingTypeQuery = searchParams.get('listingType')?.trim() || 'ALL';
    const minPrice = getOptionalNumber(searchParams.get('minPrice'));
    const maxPrice = getOptionalNumber(searchParams.get('maxPrice'));
    const minBedroomsParam = searchParams.get('minBedrooms');
    const minBedrooms = minBedroomsParam && minBedroomsParam !== 'all' ? getOptionalNumber(minBedroomsParam) : undefined;
    const minBathroomsParam = searchParams.get('minBathrooms');
    const minBathrooms = minBathroomsParam && minBathroomsParam !== 'all' ? getOptionalNumber(minBathroomsParam) : undefined;
    const selectedAmenities = searchParams.getAll('amenities');
    const locationContext = await resolveLocationContext(searchParams.get('location')?.trim() || '', prisma);
    const radiusKm = Math.max(1, Math.min(100, getOptionalNumber(searchParams.get('radiusKm')) ?? 25));

    const neighboringCountyIds = locationContext?.neighboringCountyIds ?? [];

    const searchConditions: Prisma.PropertyWhereInput[] = [];

    if (generalQueryTerm) {
      searchConditions.push({
        OR: [
          { title: { contains: generalQueryTerm, mode: 'insensitive' } },
          { description: { contains: generalQueryTerm, mode: 'insensitive' } },
          { location: { contains: generalQueryTerm, mode: 'insensitive' } },
        ],
      });
    }

    if (locationContext?.query) {
      searchConditions.push({
        OR: [
          ...(locationContext.canonicalCountyId
            ? [{ countyId: { in: [locationContext.canonicalCountyId, ...neighboringCountyIds] } }]
            : []),
          { title: { contains: locationContext.query, mode: 'insensitive' } },
          { description: { contains: locationContext.query, mode: 'insensitive' } },
          { location: { contains: locationContext.query, mode: 'insensitive' } },
        ],
      });
    }

    const baseWhere: Prisma.PropertyWhereInput = {
      status: 'ACTIVE' as const,
      ...(requestedIds.length ? { id: { in: requestedIds } } : {}),
      ...(hasViewportBounds ? { latitude: { gte: south, lte: north }, longitude: { gte: west, lte: east } } : {}),
      ...(propertyCategoryQuery === "LAND" ? { OR: [{ propertyCategory: "LAND" }, { propertyType: "Land" }] } : propertyCategoryQuery === "RESIDENTIAL" ? { propertyCategory: "RESIDENTIAL", NOT: { propertyType: "Land" } } : propertyCategoryQuery === "COMMERCIAL" ? { propertyCategory: "COMMERCIAL" } : {}),
      ...(listingTypeQuery && listingTypeQuery !== 'ALL' ? { listingType: listingTypeQuery } : {}),
      ...(propertyTypeQuery && propertyTypeQuery !== 'Any type' ? { propertyType: propertyTypeQuery } : {}),
      ...(minPrice !== undefined || maxPrice !== undefined
        ? { price: { ...(minPrice !== undefined ? { gte: minPrice } : {}), ...(maxPrice !== undefined ? { lte: maxPrice } : {}) } }
        : {}),
      ...(minBedrooms !== undefined && (!propertyCategoryQuery || propertyCategoryQuery === 'RESIDENTIAL') ? { bedrooms: { gte: Math.ceil(minBedrooms) } } : {}),
      ...(minBathrooms !== undefined && (!propertyCategoryQuery || propertyCategoryQuery === 'RESIDENTIAL') ? { bathrooms: { gte: Math.ceil(minBathrooms) } } : {}),
      ...(selectedAmenities.length ? { amenities: { hasEvery: selectedAmenities } } : {}),
      ...(searchConditions.length ? { AND: searchConditions } : {}),
    };

    const [total, rows] = await Promise.all([
      prisma.property.count({ where: baseWhere }),
      prisma.property.findMany({
        where: baseWhere,
        orderBy: [{ createdAt: 'desc' }],
        take: 500,
        include: {
          county: { select: { name: true } },
          propertyImages: { select: { id: true, url: true }, orderBy: { createdAt: 'asc' } },
          externalListings: { where: { status: 'ACTIVE' }, select: { imageUrls: true }, orderBy: { createdAt: 'asc' }, take: 1 },
          promotions: {
            where: {
              status: 'ACTIVE',
              startsAt: { lte: new Date() },
              endsAt: { gte: new Date() },
            },
            orderBy: { boost: 'desc' },
            select: {
              id: true,
              package: true,
              boost: true,
              targetLocation: true,
              targetType: true,
              minBedrooms: true,
              maxBedrooms: true,
            },
          },
        },
      }),
    ]);

    const results = rows.map((row) => {
      const promotion = row.promotions.find((candidate) => {
        const targetLocation = candidate.targetLocation?.trim().toLowerCase();
        const targetType = candidate.targetType?.trim().toLowerCase();
        const searchableLocation = [row.location, row.title, row.county?.name].filter(Boolean).join(' ').toLowerCase();
        const locationMatches = !targetLocation || searchableLocation.includes(targetLocation);
        const typeMatches = !targetType || row.propertyType.trim().toLowerCase() === targetType;
        const bedroomMatches =
          (candidate.minBedrooms == null || row.bedrooms >= candidate.minBedrooms) &&
          (candidate.maxBedrooms == null || row.bedrooms <= candidate.maxBedrooms);
        return locationMatches && typeMatches && bedroomMatches;
      });

      const distance = locationContext?.center && row.latitude != null && row.longitude != null
        ? distanceKm(locationContext.center.lat, locationContext.center.lng, row.latitude, row.longitude)
        : undefined;
      const withinRadius = distance != null && distance <= radiusKm;
      const locationSearchTerm = locationContext?.query.toLowerCase();
      const titleLocationMatch = Boolean(locationSearchTerm && row.title.toLowerCase().includes(locationSearchTerm));
      const descriptionLocationMatch = Boolean(locationSearchTerm && row.description.toLowerCase().includes(locationSearchTerm));
      const locationTextMatch = Boolean(locationSearchTerm && row.location.toLowerCase().includes(locationSearchTerm));

      const promotionBoost = promotion ? Math.min(250, Math.max(1, promotion.boost)) : 0;

      // Relevance is calculated first. Sponsored placement can only affect listings
      // that already passed the same search filters and targeting rules as organic results.
      const relevance =
        (generalQueryTerm && row.title.toLowerCase().includes(generalQueryTerm) ? 100 : 0) +
        (generalQueryTerm && row.location.toLowerCase().includes(generalQueryTerm) ? 60 : 0) +
        (titleLocationMatch ? 700 : 0) +
        (descriptionLocationMatch ? 300 : 0) +
        (locationTextMatch ? 650 : 0) +
        locationRelevanceScore(row.location + (row.county?.name ? ' ' + row.county.name : ''), locationContext) +
        (withinRadius ? 800 + Math.max(0, 200 - distance! * 8) : 0) +
        (distance != null && !withinRadius ? Math.max(0, 120 - distance) : 0);

      const packageName = promotion?.package?.trim().toLowerCase() ?? '';
      const promotionTier = promotion
        ? packageName === 'top placement' || packageName === 'premium plus' ? 3
          : packageName === 'premium' || packageName === 'premium featured' ? 2
          : 1
        : 0;

      return {
        ...toProperty({
          ...row,
          images: row.propertyImages.length
          ? row.propertyImages.map((image) => image.url ?? ('/api/properties/' + row.id + '?image=' + image.id))
          : (row.externalListings[0]?.imageUrls ?? []),
        }),
        propertyCategory: row.propertyCategory === "RESIDENTIAL" && row.propertyType === "Land" ? "LAND" : row.propertyCategory ?? (row.propertyType === "Land" ? "LAND" : "RESIDENTIAL"),
        propertyType: row.propertyType,
        status: row.status,
        availability: row.availability,
        isSponsored: Boolean(promotion),
        promotionId: promotion?.id,
        promotionLabel: promotion ? 'Sponsored' : undefined,
        promotionBoost,
        _relevanceScore: relevance,
        _promotionTier: promotionTier,
        _rankingScore: relevance + promotionBoost,
      };
    });

    // Sponsored results use dedicated placement slots rather than relying on a
    // numeric boost alone. This prevents a large organic relevance score from
    // pushing a paid listing to the bottom of the results.
    const sponsored = results
      .filter((item) => item.isSponsored)
      .sort((a, b) => {
        if (b._promotionTier !== a._promotionTier) return b._promotionTier - a._promotionTier;
        if (b.promotionBoost !== a.promotionBoost) return b.promotionBoost - a.promotionBoost;
        if (b._relevanceScore !== a._relevanceScore) return b._relevanceScore - a._relevanceScore;
        if (a.distanceKm !== undefined || b.distanceKm !== undefined) {
          if (a.distanceKm === undefined) return 1;
          if (b.distanceKm === undefined) return -1;
          if (a.distanceKm !== b.distanceKm && locationContext?.center) return a.distanceKm - b.distanceKm;
        }
        return a.title.localeCompare(b.title);
      });

    const organic = results
      .filter((item) => !item.isSponsored)
      .sort((a, b) => {
        if (b._relevanceScore !== a._relevanceScore) return b._relevanceScore - a._relevanceScore;
        if (a.distanceKm !== undefined || b.distanceKm !== undefined) {
          if (a.distanceKm === undefined) return 1;
          if (b.distanceKm === undefined) return -1;
          if (a.distanceKm !== b.distanceKm && locationContext?.center) return a.distanceKm - b.distanceKm;
        }
        if (minPrice !== undefined || maxPrice !== undefined) return a.price - b.price;
        return a.title.localeCompare(b.title);
      });

    // Reserve three sponsored positions in the first ten results, then one
    // sponsored position every ten results. This keeps paid visibility meaningful
    // without allowing sponsorship to flood the search experience.
    const merged: typeof results = [];
    let sponsoredIndex = 0;
    let organicIndex = 0;

    for (let position = 0; position < 60; position += 1) {
      const isReservedSponsoredSlot =
        position === 0 || position === 3 || position === 6 || (position >= 10 && position % 10 === 0);

      if (isReservedSponsoredSlot && sponsoredIndex < sponsored.length) {
        merged.push(sponsored[sponsoredIndex++]);
      } else if (organicIndex < organic.length) {
        merged.push(organic[organicIndex++]);
      } else if (sponsoredIndex < sponsored.length) {
        merged.push(sponsored[sponsoredIndex++]);
      } else {
        break;
      }
    }

    const response = NextResponse.json(merged.slice(0, 60).map(({ _rankingScore: _ignored, _relevanceScore: _r, _promotionTier: _t, ...property }) => property));
    response.headers.set('X-Total-Count', String(total));
    response.headers.set('X-Result-Limit', '60');
    return response;
  } catch (error) {
    console.error('API_ROUTE_ERROR: [GET /api/properties]', error);
    return NextResponse.json({ message: 'Error fetching properties.' }, { status: 500 });
  }
}
export async function POST(request: NextRequest) {
  try {
    const user = await getCurrentUser();
    const admin = await isAdminSession();
    if (!user && !admin) return NextResponse.json({ message: 'Please sign in before listing a property.' }, { status: 401 });

    const contentType = request.headers.get('content-type') || '';
    const rawData: Record<string, unknown> = {};
    const uploadedImages: ({ data: Uint8Array<ArrayBuffer>; mimeType: string } & Partial<ImageFingerprint>)[] = [];

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();

      for (const [key, value] of formData.entries()) {
        if (key === 'images' && typeof value !== 'string' && typeof value.arrayBuffer === 'function') {
          const mimeType = value.type || '';
          if (!mimeType.startsWith('image/')) {
            return NextResponse.json({ message: 'Only image files can be uploaded.' }, { status: 400 });
          }

          const bytes = await value.arrayBuffer();
          if (bytes.byteLength === 0) {
            return NextResponse.json({ message: 'An uploaded image is empty.' }, { status: 400 });
          }
          if (bytes.byteLength > 5 * 1024 * 1024) {
            return NextResponse.json({ message: 'Each image must be 5 MB or smaller.' }, { status: 400 });
          }
          const imageBytes = new Uint8Array(bytes);
          if (!isSupportedImage(imageBytes, mimeType)) {
            return NextResponse.json({ message: 'Upload a valid JPEG, PNG, GIF, or WebP image.' }, { status: 400 });
          }

          uploadedImages.push({ data: imageBytes as Uint8Array<ArrayBuffer>, mimeType: mimeType.toLowerCase() });
        } else if (typeof value === 'string') {
          rawData[key] = value;
        }
      }

      if (rawData.amenities) {
        try {
          rawData.amenities = JSON.parse(String(rawData.amenities));
        } catch {
          return NextResponse.json({ message: 'Invalid amenities data.' }, { status: 400 });
        }
      }
      if (typeof rawData.videos === 'string' && rawData.videos) {
        try { rawData.videos = JSON.parse(rawData.videos); }
        catch { return NextResponse.json({ message: 'Invalid video links.' }, { status: 400 }); }
      }
    } else {
      Object.assign(rawData, await request.json());
    }

    const fingerprints: ImageFingerprint[] = [];
    for (const image of uploadedImages) {
      const fingerprint = await fingerprintPropertyImage(image.data);
      Object.assign(image, fingerprint);
      fingerprints.push(fingerprint);
    }
    const imageDuplicates = await findPropertyImageDuplicatesForSet(fingerprints, { includePendingImports: true });
    for (let i = 0; i < fingerprints.length; i++) for (let j = 0; j < i; j++) {
      const similarity = imageFingerprintSimilarity(fingerprints[i], fingerprints[j]);
      if (similarity != null) imageDuplicates.push({ id: `selected-${j + 1}`, kind: 'PROPERTY', title: `another selected photo (${j + 1})`, location: '', status: 'CURRENT_UPLOAD', similarity });
    }
    const uniqueImageDuplicates = [...new Map(imageDuplicates.map(match => [`${match.kind}:${match.id}`, match])).values()];
    if (uniqueImageDuplicates.length && rawData.confirmDuplicateImages !== 'true' && rawData.confirmDuplicateImages !== true) {
      return NextResponse.json({ message: 'Some photos look similar to images already in Nyumba-Finder. Review the matches before continuing.', duplicateImages: uniqueImageDuplicates }, { status: 409 });
    }

    const title = getString(rawData.title, 'Untitled Property');
    const description = getString(rawData.description);
    const location = getString(rawData.location, 'Unknown Location');
    const price = getNumber(rawData.price);
    const propertyCategory = getString(rawData.propertyCategory, 'RESIDENTIAL').toUpperCase();
    if (!['RESIDENTIAL', 'COMMERCIAL', 'LAND'].includes(propertyCategory)) return NextResponse.json({ message: 'Please select a valid property category.' }, { status: 400 });
    const propertyType = getString(rawData.propertyType, propertyCategory === 'LAND' ? 'Land' : propertyCategory === 'COMMERCIAL' ? 'Office Space' : 'Apartment');
    const allowedTypes: Record<string, string[]> = {
      RESIDENTIAL: ['Apartment', 'Bedsitter', 'Single Room', 'Maisonette', 'Townhouse', 'Bungalow', 'Villa', 'House', 'Shared accommodation'],
      COMMERCIAL: ['Office Space', 'Retail Shop', 'Showroom', 'Warehouse', 'Industrial Space', 'Co-working Space', 'Business Premises'],
      LAND: ['Land'],
    };
    if (!allowedTypes[propertyCategory].includes(propertyType)) return NextResponse.json({ message: 'The selected property type does not match its category.' }, { status: 400 });
    const bedrooms = Math.max(0, Math.trunc(getNumber(rawData.bedrooms)));
    const bathrooms = propertyCategory !== 'RESIDENTIAL' || propertyType === 'Land'
      ? 0
      : Math.max(1, Math.trunc(getNumber(rawData.bathrooms, 1)));
    const sizeSqm = getOptionalNumber(rawData.area);
    const amenities = getStringArray(rawData.amenities);
    const videos = getStringArray(rawData.videos).map((value) => value.trim()).filter(Boolean);
    if (videos.length > 5 || videos.some((value) => { try { return !['http:', 'https:'].includes(new URL(value).protocol) || value.length > 2048; } catch { return true; } })) return NextResponse.json({ message: 'Add up to five valid HTTP or HTTPS video links.' }, { status: 400 });
    const phoneNumber = getOptionalString(rawData.phoneNumber);
    const requestedPartnerContactId = getOptionalString(rawData.partnerContactId);
    const canSetPartnerContact = admin || (!!user && new Set([
      'jaykurgat1@gmail.com',
      'jaykurgat@gmail.com',
    ]).has((user.email ?? '').trim().toLowerCase()));
    if (requestedPartnerContactId && !canSetPartnerContact) return NextResponse.json({ message: 'You are not allowed to associate a partner contact.' }, { status: 403 });
    if (requestedPartnerContactId) {
      const contact = await prisma.partnerContact.findUnique({ where: { id: requestedPartnerContactId }, select: { id: true } });
      if (!contact) return NextResponse.json({ message: 'Selected partner contact was not found.' }, { status: 400 });
    }
    let resolvedPartnerContactId: string | undefined = requestedPartnerContactId;
    if (canSetPartnerContact && rawData.partnerMode === 'new') {
      let details: any;
      try { details = JSON.parse(String(rawData.partnerContact || '{}')); } catch { return NextResponse.json({ message: 'Invalid partner contact details.' }, { status: 400 }); }
      const companyName = typeof details.companyName === 'string' ? details.companyName.trim() : '';
      if (!companyName) return NextResponse.json({ message: 'Agency / company name is required for a new partner.' }, { status: 400 });
      const createdContact = await prisma.partnerContact.create({ data: {
        companyName: companyName.slice(0, 200),
        contactName: typeof details.contactName === 'string' ? details.contactName.trim().slice(0, 200) || null : null,
        phone: typeof details.phone === 'string' ? details.phone.trim().slice(0, 80) || null : null,
        whatsapp: typeof details.whatsapp === 'string' ? details.whatsapp.trim().slice(0, 80) || null : null,
        email: typeof details.email === 'string' ? details.email.trim().slice(0, 200) || null : null,
      }});
      resolvedPartnerContactId = createdContact.id;
    }
    if (canSetPartnerContact && rawData.partnerMode === 'none') resolvedPartnerContactId = undefined;
    const listingType = getString(rawData.listingType, 'FOR_RENT');
    const pricePeriod = getString(rawData.pricePeriod, listingType === 'FOR_SALE' ? 'ONE_TIME' : listingType === 'SHORT_STAY' ? 'NIGHT' : 'MONTH');
    const shortStayMinNights = getOptionalNumber(rawData.shortStayMinNights);
    const shortStayMaxNights = getOptionalNumber(rawData.shortStayMaxNights);
    const cleaningFee = getOptionalNumber(rawData.cleaningFee);
    const securityDeposit = getOptionalNumber(rawData.securityDeposit);
    const maxGuests = getOptionalNumber(rawData.maxGuests);
    const allowedListingTypes = new Set(['FOR_RENT', 'FOR_SALE', 'SHORT_STAY']);
    const allowedPricePeriods = new Set(['MONTH', 'WEEK', 'NIGHT', 'ONE_TIME']);
    if (!allowedListingTypes.has(listingType) || !allowedPricePeriods.has(pricePeriod)) {
      return NextResponse.json({ message: 'Invalid listing type or price period.' }, { status: 400 });
    }
    if (listingType === 'FOR_SALE' && pricePeriod !== 'ONE_TIME') {
      return NextResponse.json({ message: 'Sale listings must use a one-time price.' }, { status: 400 });
    }
    if (listingType === 'SHORT_STAY' && pricePeriod !== 'NIGHT') {
      return NextResponse.json({ message: 'Short-stay listings must use a nightly price.' }, { status: 400 });
    }
    if (shortStayMinNights != null && shortStayMaxNights != null && shortStayMinNights > shortStayMaxNights) {
      return NextResponse.json({ message: 'Minimum nights cannot exceed maximum nights.' }, { status: 400 });
    }

    if (title === 'Untitled Property' || price <= 0 || location === 'Unknown Location') {
      return NextResponse.json({ message: 'Missing or invalid required fields: title, price, and location must be valid.' }, { status: 400 });
    }

    if (uploadedImages.length > 10) {
      return NextResponse.json({ message: 'You can upload a maximum of 10 images.' }, { status: 400 });
    }

    const result = await prisma.$transaction(async (tx) => {
      const requestedCountyId = getOptionalString(rawData.countyId);
      const requestedLocationNodeId = getOptionalString(rawData.locationNodeId);
      const matchedNode = requestedLocationNodeId
        ? await tx.locationNode.findFirst({ where: { id: requestedLocationNodeId, searchable: true } })
        : await tx.locationNode.findFirst({
            where: { name: { equals: location.trim(), mode: 'insensitive' }, searchable: true },
            orderBy: [{ level: 'asc' }, { name: 'asc' }],
          });
      if (!matchedNode) {
        throw new Error('Please select a valid location from the location suggestions.');
      }
      if (requestedCountyId && matchedNode.countyId !== requestedCountyId) {
        throw new Error('The selected location does not belong to the selected county.');
      }

      // Capture an unrecognized area for a best-effort review submission after the
      // property transaction commits. A location-review problem must never block a listing.
      const areaName = location.trim();
      const areaSlug = areaName.toLowerCase().normalize('NFKD').replace(/[\\u0300-\\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const existingArea = await tx.locationNode.findFirst({
        where: {
          countyId: matchedNode.countyId,
          parentId: matchedNode.id,
          name: { equals: areaName, mode: 'insensitive' },
        },
        select: { id: true },
      });
      const pendingLocationSubmission = !existingArea && areaSlug
        ? {
            countyId: matchedNode.countyId,
            parentId: matchedNode.id,
            name: areaName,
            slug: areaSlug,
          }
        : null;

      const latitude = getOptionalNumber(rawData.latitude) ?? matchedNode.latitude ?? undefined;
      const longitude = getOptionalNumber(rawData.longitude) ?? matchedNode.longitude ?? undefined;
      const countyId = matchedNode.countyId;
      const created = await tx.property.create({
        data: {
          ownerId: user?.id ?? null,
          title, description, location, price, listingType, pricePeriod, shortStayMinNights, shortStayMaxNights, cleaningFee, securityDeposit, maxGuests, bedrooms, bathrooms, sizeSqm, amenities, images: [], videos, phoneNumber, propertyCategory, propertyType, status: 'ACTIVE',
          ...(canSetPartnerContact ? { partnerContactId: resolvedPartnerContactId ?? null } : {}),
          latitude,
          longitude,
          countyId,
          locationNodeId: matchedNode.id,
          locationSource: getOptionalString(rawData.locationSource) ?? 'USER_SELECTED',
          locationAccuracy: getOptionalNumber(rawData.latitude) != null && getOptionalNumber(rawData.longitude) != null ? 'PROPERTY_PIN' : (matchedNode.latitude != null && matchedNode.longitude != null ? 'LOCATION_NODE' : 'AREA_ONLY'),
        },
      });

      if (uploadedImages.length) {
        const storedImages: { id: string; url: string | null }[] = [];
        for (const image of uploadedImages) {
          const imageUrl = await storePropertyImage(created.id, image.data, image.mimeType);
          const stored = await tx.propertyImage.create({
            data: {
              propertyId: created.id,
              data: null,
              url: imageUrl,
              mimeType: image.mimeType,
              exactHash: image.exactHash,
              perceptualHash: image.perceptualHash,
            },
            select: { id: true, url: true },
          });
          storedImages.push(stored);
        }

        await tx.property.update({
          where: { id: created.id },
          data: {
            images: storedImages.map(
              (image) => image.url ?? ('/api/properties/' + created.id + '?image=' + image.id)
            ),
          },
        });
      }

      const finalProperty = await tx.property.findUnique({ where: { id: created.id } });
      return { property: finalProperty, pendingLocationSubmission };
    });

    if (!result?.property) {
      return NextResponse.json({ message: 'Property could not be created.' }, { status: 500 });
    }

    if (result.pendingLocationSubmission) {
      try {
        const slugCollision = await prisma.locationNode.findFirst({
          where: {
            countyId: result.pendingLocationSubmission.countyId,
            level: 'AREA',
            slug: result.pendingLocationSubmission.slug,
            parentId: result.pendingLocationSubmission.parentId,
          },
          select: { id: true },
        });
        if (!slugCollision) {
          await prisma.locationNode.create({
            data: {
              ...result.pendingLocationSubmission,
              level: 'AREA',
              searchable: false,
              source: 'USER_SUBMITTED_PENDING_REVIEW',
            },
          });
        }
      } catch (locationReviewError) {
        // The property is already saved and must remain live even if the review queue
        // cannot record this location right now. Log it for operational follow-up.
        console.error('LOCATION_SUBMISSION_CREATE_FAILED:', locationReviewError);
      }
    }

    const property = toProperty(result.property);
    return NextResponse.json({ message: 'Property listed successfully', propertyId: result.property.id, property }, { status: 201 });
  } catch (error: any) {
    console.error('API_ROUTE_ERROR: [POST /api/properties]', error);
    if (error instanceof SyntaxError) return NextResponse.json({ message: 'Invalid JSON payload' }, { status: 400 });
    console.error('Property creation detail:', error);
    return NextResponse.json({ message: error?.message || 'Error listing property.' }, { status: 500 });
  }
}
