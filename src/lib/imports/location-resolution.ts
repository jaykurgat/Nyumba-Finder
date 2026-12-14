import { prisma } from '@/lib/prisma';

const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const ignoredWords = new Set(['apartment', 'property', 'available', 'bedroom', 'bedrooms', 'bathroom', 'bathrooms', 'house', 'home', 'rent', 'sale', 'selling', 'located', 'situated', 'nearby', 'kenya', 'county', 'estate']);
const levelRank: Record<string, number> = { ESTATE: 8, NEIGHBORHOOD: 8, AREA: 7, VILLAGE: 6, LOCALITY: 6, ADMIN_LOCATION: 5, TOWN: 4, CITY: 4, ADMIN_UNIT: 3 };

function locationPhrases(text: string, extractedLocation?: string | null) {
  const phrases = new Set<string>();
  if (extractedLocation?.trim()) phrases.add(extractedLocation.trim());
  const patterns = [
    /\b(?:located|situated|based|found)\s+(?:in|at|near)\s+([^\n.;|]{2,70})/gi,
    /\b(?:location|address|estate|neighbou?rhood|area)\s*[:\-]\s*([^\n.;|]{2,70})/gi,
    /\b(?:in|near|around)\s+([\p{L}\p{M}][\p{L}\p{M}'’.-]*(?:\s+[\p{L}\p{M}][\p{L}\p{M}'’.-]*){0,3})/giu,
  ];
  for (const pattern of patterns) {
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(text)) && phrases.size < 30) {
      const phrase = match[1].trim().split(/\b(?:with|featuring|comprising|for sale|for rent|available|bedrooms?|bathrooms?|price|KSh|KES)\b/i)[0].trim();
      if (phrase.length >= 3 && phrase.length <= 70) phrases.add(phrase);
    }
  }
  return [...phrases].slice(0, 30);
}

export async function resolveImportedLocation(text: string, extractedLocation?: string | null) {
  const normalizedText = ` ${normalize(text)} `;
  const phrases = locationPhrases(text, extractedLocation);
  const tokens = [...new Set(phrases.flatMap(phrase => normalize(phrase).split(' ')).filter(token => token.length >= 3 && !ignoredWords.has(token)))].slice(0, 24);

  const candidates = tokens.length ? await prisma.locationNode.findMany({
    where: {
      searchable: true,
      OR: tokens.flatMap(token => [
        { name: { contains: token, mode: 'insensitive' as const } },
        { aliases: { some: { alias: { contains: token, mode: 'insensitive' as const } } } },
      ]),
    },
    select: { id: true, name: true, level: true, countyId: true, parentId: true, latitude: true, longitude: true, searchPriority: true, county: { select: { name: true } }, parent: { select: { name: true } }, aliases: { select: { alias: true } } },
    take: 250,
  }) : [];

  const matches = candidates.flatMap(node => {
    const names = [node.name, ...node.aliases.map(alias => alias.alias)];
    const matchedName = names.map(name => normalize(name)).filter(name => name.length >= 3 && normalizedText.includes(` ${name} `)).sort((a, b) => b.length - a.length)[0];
    if (!matchedName) return [];
    const inExplicitPhrase = phrases.some(phrase => ` ${normalize(phrase)} `.includes(` ${matchedName} `));
    return [{ node, matchedName, inExplicitPhrase }];
  }).sort((a, b) => Number(b.inExplicitPhrase) - Number(a.inExplicitPhrase) || b.matchedName.length - a.matchedName.length || (levelRank[b.node.level] ?? 0) - (levelRank[a.node.level] ?? 0) || b.node.searchPriority - a.node.searchPriority);

  const match = matches[0];
  if (match) {
    const node = match.node;
    const broadRegion = node.parent?.name || node.county.name.replace(/\s+City$/i, '');
    return {
      id: node.id, countyId: node.countyId, latitude: node.latitude, longitude: node.longitude,
      location: node.parent ? `${node.name}, ${broadRegion}` : node.name,
      accuracy: 'SOURCE_LOCATION_MATCH' as const,
    };
  }

  const nairobiCounty = await prisma.county.findUnique({ where: { name: 'Nairobi City' }, select: { id: true } });
  const nairobiNode = nairobiCounty ? await prisma.locationNode.findFirst({
    where: { countyId: nairobiCounty.id, name: { equals: 'Nairobi', mode: 'insensitive' }, level: { in: ['TOWN', 'CITY'] }, searchable: true },
    orderBy: { searchPriority: 'desc' },
    select: { id: true, countyId: true, latitude: true, longitude: true },
  }) : null;
  return {
    id: nairobiNode?.id ?? null,
    countyId: nairobiNode?.countyId ?? nairobiCounty?.id ?? null,
    latitude: nairobiNode?.latitude ?? null,
    longitude: nairobiNode?.longitude ?? null,
    location: 'Nairobi',
    accuracy: 'NAIROBI_GENERAL_FALLBACK' as const,
  };
}
