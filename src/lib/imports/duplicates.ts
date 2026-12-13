import { createHash } from 'node:crypto';

export type DuplicateAttributes = {
  title?: string | null; description?: string | null; sourceDescription?: string | null;
  sourceUrl?: string | null; location?: string | null; price?: number | null;
  currency?: string | null; bedrooms?: number | null; bathrooms?: number | null;
  propertyType?: string | null; listingType?: string | null; propertyCategory?: string | null;
  sizeSqm?: number | null;
};

export type DuplicateCandidate = {
  id: string; kind: 'PENDING_IMPORT' | 'PUBLISHED_PROPERTY'; title: string;
  sourceUrl?: string | null; location?: string | null; price?: number | null;
  currency?: string | null; sourceName?: string | null; status?: string | null;
  similarity: number; classification: 'EXACT_DUPLICATE' | 'POSSIBLE_DUPLICATE' | 'UPDATE_CANDIDATE';
  reasons: string[];
};

export function normalizeDuplicateContent(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
}

export function contentFingerprint(value: string) {
  const normalized = normalizeDuplicateContent(value);
  return normalized ? createHash('sha256').update(normalized).digest('hex') : null;
}

export function canonicalizePropertyUrl(value?: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value.trim());
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    url.hostname = url.hostname.toLowerCase().replace(/^www\./, '');
    if ((url.protocol === 'https:' && url.port === '443') || (url.protocol === 'http:' && url.port === '80')) url.port = '';
    url.hash = '';
    const kept = [...url.searchParams.entries()].filter(([key]) => !/^(utm_.+|fbclid|gclid|dclid|msclkid|ref|referrer|source|campaign|_ga)$/i.test(key));
    url.search = '';
    kept.sort(([a, av], [b, bv]) => a.localeCompare(b) || av.localeCompare(bv)).forEach(([key, val]) => url.searchParams.append(key, val));
    url.pathname = url.pathname.replace(/\/{2,}/g, '/').replace(/\/$/, '') || '/';
    return url.toString().replace(/\/$/, url.search ? '' : '/') ;
  } catch { return null; }
}

function tokenSimilarity(left: string, right: string) {
  const a = new Set(normalizeDuplicateContent(left).split(' ').filter(token => token.length > 2));
  const b = new Set(normalizeDuplicateContent(right).split(' ').filter(token => token.length > 2));
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const token of a) if (b.has(token)) shared++;
  return 2 * shared / (a.size + b.size);
}

function valuesMatch(a?: string | null, b?: string | null) {
  if (!a || !b) return false;
  const na = normalizeDuplicateContent(a); const nb = normalizeDuplicateContent(b);
  return na === nb || (na.length > 3 && nb.length > 3 && (na.includes(nb) || nb.includes(na)));
}

export function compareDuplicateListings(existing: DuplicateAttributes, incoming: DuplicateAttributes) {
  const reasons: string[] = [];
  const sameUrl = !!canonicalizePropertyUrl(existing.sourceUrl) && canonicalizePropertyUrl(existing.sourceUrl) === canonicalizePropertyUrl(incoming.sourceUrl);
  const oldContent = existing.sourceDescription || existing.description || '';
  const newContent = incoming.sourceDescription || incoming.description || '';
  const sameNormalizedContent = !!contentFingerprint(oldContent) && contentFingerprint(oldContent) === contentFingerprint(newContent);
  const titleSimilarity = tokenSimilarity(existing.title || '', incoming.title || '');
  const exactContent = sameNormalizedContent && (titleSimilarity >= .65 || valuesMatch(existing.location, incoming.location));
  const textScore = tokenSimilarity(oldContent || existing.title || '', newContent || incoming.title || '');
  const structured: Array<[string, boolean]> = [
    ['location', valuesMatch(existing.location, incoming.location)],
    ['property type', valuesMatch(existing.propertyType, incoming.propertyType)],
    ['transaction', valuesMatch(existing.listingType, incoming.listingType)],
    ['category', valuesMatch(existing.propertyCategory, incoming.propertyCategory)],
    ['currency', valuesMatch(existing.currency, incoming.currency)],
    ['bedrooms', existing.bedrooms != null && incoming.bedrooms != null && existing.bedrooms === incoming.bedrooms],
    ['bathrooms', existing.bathrooms != null && incoming.bathrooms != null && existing.bathrooms === incoming.bathrooms],
    ['floor/land area', existing.sizeSqm != null && incoming.sizeSqm != null && Math.abs(existing.sizeSqm-incoming.sizeSqm) <= Math.max(2, existing.sizeSqm*.03)],
  ];
  const matched = structured.filter(([, yes]) => yes).map(([name]) => name);
  const priceEqual = existing.price != null && incoming.price != null && existing.price === incoming.price;
  const priceClose = existing.price != null && incoming.price != null && existing.price > 0 && incoming.price > 0 && Math.abs(existing.price-incoming.price) <= Math.max(1_000, Math.max(existing.price,incoming.price)*.05);
  if (sameUrl) reasons.push('Same canonical property URL');
  if (exactContent) reasons.push('Exact normalized source description');
  if (textScore >= .7) reasons.push(`Description wording is ${Math.round(textScore*100)}% similar`);
  if (matched.length) reasons.push(`Matching details: ${matched.join(', ')}`);
  if (priceEqual) reasons.push('Same price');
  else if (existing.price != null && incoming.price != null) reasons.push('Price changed; may be a listing revision');
  const genericText = textScore >= .78 && matched.length === 0 && !sameUrl && !exactContent;
  const duplicate = sameUrl || exactContent || (!genericText && ((textScore >= .78 && matched.length >= 1) || (textScore >= .66 && matched.length >= 3) || (matched.length >= 5 && priceClose)));
  const contradictoryDetails = [
    existing.location && incoming.location && !valuesMatch(existing.location, incoming.location),
    existing.propertyType && incoming.propertyType && !valuesMatch(existing.propertyType, incoming.propertyType),
    existing.listingType && incoming.listingType && !valuesMatch(existing.listingType, incoming.listingType),
    existing.bedrooms != null && incoming.bedrooms != null && existing.bedrooms !== incoming.bedrooms,
    existing.bathrooms != null && incoming.bathrooms != null && existing.bathrooms !== incoming.bathrooms,
  ].some(Boolean);
  const revision = sameUrl && ((existing.price != null && incoming.price != null && !priceEqual) || contradictoryDetails);
  if (!duplicate && !sameUrl && !exactContent && !((textScore >= .78 && matched.length >= 1) || (textScore >= .66 && matched.length >= 3) || (matched.length >= 5 && priceClose))) return null;
  const similarity = sameUrl || exactContent ? 100 : Math.round(Math.min(1, (textScore*.55 + Math.min(1, matched.length/5)*.35 + (priceClose? .1 : 0)))*100);
  return { similarity, reasons, classification: revision ? 'UPDATE_CANDIDATE' as const : sameUrl || exactContent ? 'EXACT_DUPLICATE' as const : 'POSSIBLE_DUPLICATE' as const };
}

// Kept for existing scan and publication safeguards; the richer importer check uses compareDuplicateListings.
export function isLikelyDuplicateProperty(
  existing: { title: string; location: string; price?: number | null; bedrooms?: number | null },
  incoming: { title: string; location?: string | null; price?: number | null; bedrooms?: number | null },
) {
  const titleSimilarity = tokenSimilarity(existing.title, incoming.title);
  if (titleSimilarity < 0.75) return false;
  if (existing.location && incoming.location && tokenSimilarity(existing.location, incoming.location) < 0.5) return false;
  if (existing.bedrooms != null && incoming.bedrooms != null && existing.bedrooms !== incoming.bedrooms) return false;
  if (existing.price != null && incoming.price != null) {
    const tolerance = Math.max(50_000, Math.max(existing.price, incoming.price) * 0.05);
    if (Math.abs(existing.price - incoming.price) > tolerance) return false;
  }
  return true;
}
