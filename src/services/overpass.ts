import OpeningHours from 'opening_hours';
import type { BarPlace, FetchBarsResult, OpenStatus, VenueCategory } from '../types';
import {
  calculateBearingDegrees,
  estimateWalkingMinutes,
  haversineDistanceMeters,
} from '../utils/geo';

const PRIMARY_OVERPASS = 'https://overpass-api.de/api/interpreter';
const FALLBACK_OVERPASS_ENDPOINTS = [
  'https://z.overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];
const QLEVER_OSM_ENDPOINT = 'https://qlever.dev/api/osm-planet';

const CACHE_STORAGE_KEY = 'bar-compass:venue-cache:v3';
const CACHE_SOFT_TTL_MS = 15 * 60 * 1000;
const CACHE_OFFLINE_MAX_AGE_MS = 12 * 60 * 60 * 1000;
const CACHE_MAX_ENTRIES = 6;

export type FetchScope = VenueCategory | 'all';

const AMENITY_BAR_VALUES = new Set(['bar', 'pub', 'biergarten']);
const SUPPORTED_AMENITY_VALUES = new Set([
  'bar',
  'pub',
  'biergarten',
  'nightclub',
]);
const SUPPORTED_SHOP_VALUES = new Set(['alcohol', 'convenience', 'kiosk', 'supermarket']);

const VENUE_TYPE_LABELS: Record<string, string> = {
  bar: 'Bar',
  pub: 'Pub',
  biergarten: 'Beer Garden',
  nightclub: 'Nightclub',
  alcohol: 'Liquor Store',
  convenience: 'Convenience Store',
  kiosk: 'Kiosk',
  supermarket: 'Supermarket',
};

interface RawVenueRecord {
  id: string;
  name: string;
  amenity?: string;
  shop?: string;
  venueTypeLabel: string;
  categories: VenueCategory[];
  lat: number;
  lon: number;
  openingHoursRaw?: string;
  address?: string;
}

interface OverpassElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: {
    lat: number;
    lon: number;
  };
  tags?: Record<string, string>;
}

interface OverpassResponse {
  elements?: OverpassElement[];
  remark?: string;
  error?: string;
}

interface QLeverBinding {
  osm?: { value: string };
  name?: { value: string };
  altName?: { value: string };
  brand?: { value: string };
  website?: { value: string };
  amenity?: { value: string };
  leisure?: { value: string };
  shop?: { value: string };
  oh?: { value: string };
  street?: { value: string };
  housenumber?: { value: string };
  barTag?: { value: string };
  cuisine?: { value: string };
  drinkAlcohol?: { value: string };
  drinkBeer?: { value: string };
  drinkCraftBeer?: { value: string };
  drinkDraftBeer?: { value: string };
  drinkWine?: { value: string };
  brewery?: { value: string };
  microbrewery?: { value: string };
  dance?: { value: string };
  dancefloor?: { value: string };
  nightclubTag?: { value: string };
  description?: { value: string };
  musicGenre?: { value: string };
  wkt?: { value: string };
}

interface QLeverResponse {
  results?: {
    bindings?: QLeverBinding[];
  };
}

interface BarClassificationInput {
  amenity?: string;
  leisure?: string;
  name?: string;
  altName?: string;
  website?: string;
  barTag?: string;
  cuisine?: string;
  drinkAlcohol?: string;
  drinkBeer?: string;
  drinkCraftBeer?: string;
  drinkDraftBeer?: string;
  drinkDraughtBeer?: string;
  drinkWine?: string;
  brewery?: string;
  microbrewery?: string;
  dance?: string;
  dancefloor?: string;
  nightclubTag?: string;
  description?: string;
  musicGenre?: string;
  realAle?: string;
  cask?: string;
}

interface CachedCell {
  lat: number;
  lon: number;
  radiusMeters: number;
  scope: FetchScope;
  fetchedAt: number;
  records: RawVenueRecord[];
}

const NON_ALCOHOL_BAR_RE =
  /\b(juice\s*bar|espresso\s*bar|coffee\s*bar|kaffebar|milk\s*bar|salad\s*bar|sushi\s*bar|hookah|shisha|oxygen\s*bar|tea\s*bar|smoothie\s*bar|cereal\s*bar|protein\s*bar|snack\s*bar)\b/i;

const EXPLICIT_DRINK_RE =
  /\b(beer|bier|øl|oel|pub|brew|brewery|brewpub|taproom|taphouse|cocktail|wine|vino|ale|stout|lager|bodega|værtshus|kro|bar)\b/i;

const WINE_BAR_RE =
  /\b(wine\s*bar|wine\s*house|wine\s*room|wine\s*cellar|wine\s*shop|wines|wine|vinbar|vinbaren|vinbix|vincaf[eé]|vinotek|vinbodega|vinhus|enoteca|weinbar|weinstube|bar\s*[àa]\s*vin|vino|champagne\s*bar)\b|\bvin\s*&|\bog\s+vin\b|vinbar|vincaf[eé]/i;

const EXPLICIT_BEER_RE =
  /\b(beer|bier|øl|oel|pub|brew|brewery|brewpub|taproom|taphouse|ale|stout|lager|ipa|pilsner|bodega|værtshus|kro)\b|ølbar|ølsnedker|beerbar/i;

const DANCE_STUDIO_RE =
  /\b(dansestudie|dance\s*studio|dance\s*school|danseskole|ballet|salsa\s*school|mambo\s*klub|ballroom|academy|danceworks|fitness|zumba|pilates|choreography)\b/i;

const NON_DANCE_CLUB_RE =
  /\b(comedy|jazz|strip\s*club|striptease|adult_entertainment|gentlemen'?s|cabaret|burlesque|redlight|darts|flight\s*club|poolhall|sports?\s*bar|rum\s*club|gin\s*club|whisky\s*club|cigar\s*club|book\s*club|golf|chess|bodega|værtshus|vinstue|ale\s*house|hop\s*house|taproom|taphouse|brewery)\b/i;

const STRICT_DANCE_BAR_RE =
  /\b(night\s*club|nightclub|natklub|disco|diskotek|discotheque|dance\s*bar|dance\s*club|dansebar|dansested|dancefloor|dance\s*floor|rave|techno)\b|bier\s*bar|kuhstall|shen\s*mao|hornsleth|australian\s*bar|aussie\s*bar|zwei\s*grosse/i;

const NON_ALCOHOL_BAR_TYPES = new Set([
  'hookah',
  'shisha',
  'juice',
  'milk',
  'oxygen',
  'tea',
  'coffee',
  'espresso',
  'salad',
  'sushi',
]);

const POSITIVE_BEER_VALUES = new Set([
  'yes',
  'designated',
  'served',
  'draught',
  'draft',
  'tap',
  'craft',
  'bottled',
]);

const WINE_BAR_TYPES = new Set(['wine', 'champagne']);
const DANCE_BAR_TYPES = new Set(['club', 'dance', 'disco', 'nightclub']);
const WINE_ONLY_VALUES = new Set(['yes', 'designated', 'only', 'served']);

function isTruthyTag(val: string | undefined): boolean {
  return Boolean(val && val.toLowerCase() !== 'no');
}

function isAlcoholServingBar(input: BarClassificationInput): boolean {
  if (input.amenity !== 'bar') {
    return true;
  }

  if (input.drinkAlcohol?.toLowerCase() === 'no') {
    return false;
  }

  if (NON_ALCOHOL_BAR_TYPES.has((input.barTag ?? '').toLowerCase())) {
    return false;
  }

  const cuisineLower = (input.cuisine ?? '').toLowerCase();
  if (
    cuisineLower.includes('coffee') ||
    cuisineLower.includes('juice') ||
    cuisineLower.includes('bubble_tea') ||
    cuisineLower.includes('sushi')
  ) {
    return false;
  }

  const searchText = [input.name, input.altName, input.website]
    .filter(Boolean)
    .join(' ');
  if (
    searchText &&
    NON_ALCOHOL_BAR_RE.test(searchText) &&
    !EXPLICIT_DRINK_RE.test(searchText.replace(NON_ALCOHOL_BAR_RE, ''))
  ) {
    return false;
  }

  return true;
}

function hasExplicitBeerTag(input: BarClassificationInput): boolean {
  return (
    isTruthyTag(input.brewery) ||
    isTruthyTag(input.microbrewery) ||
    isTruthyTag(input.realAle) ||
    isTruthyTag(input.cask) ||
    POSITIVE_BEER_VALUES.has((input.drinkBeer ?? '').toLowerCase()) ||
    POSITIVE_BEER_VALUES.has((input.drinkCraftBeer ?? '').toLowerCase()) ||
    POSITIVE_BEER_VALUES.has((input.drinkDraftBeer ?? '').toLowerCase()) ||
    POSITIVE_BEER_VALUES.has((input.drinkDraughtBeer ?? '').toLowerCase())
  );
}

function isWineFocusedBar(input: BarClassificationInput): boolean {
  if (input.drinkBeer?.toLowerCase() === 'no') {
    return true;
  }
  if (hasExplicitBeerTag(input)) {
    return false;
  }
  if (WINE_BAR_TYPES.has((input.barTag ?? '').toLowerCase())) {
    return true;
  }
  const cuisineLower = (input.cuisine ?? '').toLowerCase();
  if (cuisineLower.includes('wine') && !cuisineLower.includes('beer')) {
    return true;
  }
  if (WINE_ONLY_VALUES.has((input.drinkWine ?? '').toLowerCase())) {
    return true;
  }
  const searchText = [input.name, input.altName, input.website]
    .filter(Boolean)
    .join(' ');
  if (searchText && WINE_BAR_RE.test(searchText) && !EXPLICIT_BEER_RE.test(searchText)) {
    return true;
  }
  return false;
}

function isDanceVenue(
  validAmenity: string | undefined,
  leisure: string | undefined,
  input: BarClassificationInput
): { isDance: boolean; danceLabel?: string } {
  const searchText = [
    input.name,
    input.altName,
    input.description,
    input.musicGenre,
    input.website,
  ]
    .filter(Boolean)
    .join(' ');

  if (validAmenity === 'nightclub') {
    if (NON_DANCE_CLUB_RE.test(searchText)) {
      return { isDance: false };
    }
    return { isDance: true, danceLabel: 'Nightclub' };
  }

  if (leisure === 'dance') {
    if (DANCE_STUDIO_RE.test(searchText)) {
      return { isDance: false };
    }
    if (
      isTruthyTag(input.dance) ||
      /\b(club|venue|electronic|techno|bar|night|music|dj)\b/i.test(searchText)
    ) {
      return { isDance: true, danceLabel: 'Dance Club' };
    }
    return { isDance: false };
  }

  if (validAmenity === 'bar' || validAmenity === 'pub') {
    if (
      isTruthyTag(input.dance) ||
      isTruthyTag(input.dancefloor) ||
      isTruthyTag(input.nightclubTag) ||
      DANCE_BAR_TYPES.has((input.barTag ?? '').toLowerCase())
    ) {
      return { isDance: true, danceLabel: 'Dance Bar' };
    }

    const isNonDanceSpot =
      NON_DANCE_CLUB_RE.test(searchText) ||
      (input.barTag ?? '').toLowerCase() === 'sportsbar';

    if (validAmenity === 'bar' && !isNonDanceSpot && searchText && STRICT_DANCE_BAR_RE.test(searchText)) {
      return { isDance: true, danceLabel: 'Dance Bar' };
    }
  }

  return { isDance: false };
}

function resolveVenueClassification(
  amenityRaw: string | undefined,
  shopRaw: string | undefined,
  leisureRaw: string | undefined,
  barCheckInput: Omit<BarClassificationInput, 'amenity' | 'leisure'>
): {
  amenity?: string;
  shop?: string;
  venueTypeLabel: string;
  categories: VenueCategory[];
} | null {
  const amenity =
    amenityRaw && SUPPORTED_AMENITY_VALUES.has(amenityRaw) ? amenityRaw : undefined;
  const shop =
    shopRaw && SUPPORTED_SHOP_VALUES.has(shopRaw) ? shopRaw : undefined;
  const leisure = leisureRaw === 'dance' ? 'dance' : undefined;

  if (!amenity && !shop && !leisure) {
    return null;
  }

  const validAmenity =
    amenity === 'bar'
      ? isAlcoholServingBar({ amenity, ...barCheckInput })
        ? 'bar'
        : undefined
      : amenity;

  if (!validAmenity && !shop && !leisure) {
    return null;
  }

  const isWineBar =
    validAmenity === 'bar' && isWineFocusedBar({ amenity: validAmenity, ...barCheckInput });
  const isBrewpub =
    validAmenity === 'bar' &&
    (isTruthyTag(barCheckInput.microbrewery) || isTruthyTag(barCheckInput.brewery));

  const danceCheck = !isWineBar
    ? isDanceVenue(validAmenity, leisure, barCheckInput)
    : { isDance: false };

  const categories: VenueCategory[] = [];
  if (validAmenity && AMENITY_BAR_VALUES.has(validAmenity) && !isWineBar) {
    categories.push('bars');
  }
  if (danceCheck.isDance) {
    categories.push('dance');
  }
  if (
    validAmenity === 'bar' ||
    validAmenity === 'pub' ||
    validAmenity === 'biergarten' ||
    (shop && SUPPORTED_SHOP_VALUES.has(shop))
  ) {
    categories.push('alcohol');
  }

  if (categories.length === 0) {
    return null;
  }

  const primaryKey = validAmenity ?? shop ?? 'bar';
  const venueTypeLabel =
    danceCheck.danceLabel ??
    (isWineBar
      ? 'Wine Bar'
      : isBrewpub
        ? 'Brewpub'
        : (VENUE_TYPE_LABELS[primaryKey] ?? 'Venue'));

  return {
    amenity: validAmenity,
    shop,
    venueTypeLabel,
    categories,
  };
}

export function evaluateOpeningHours(
  raw: string | undefined,
  lat: number,
  lon: number,
  now: Date = new Date()
): { openStatus: OpenStatus; nextChange?: Date } {
  if (!raw || !raw.trim()) {
    return { openStatus: 'unknown' };
  }

  try {
    let oh: OpeningHours;
    try {
      oh = new OpeningHours(raw, {
        lat: String(lat),
        lon: String(lon),
        address: {},
      });
    } catch {
      oh = new OpeningHours(raw, null);
    }

    const isUnknown = oh.getUnknown(now);
    if (isUnknown) {
      return { openStatus: 'unknown' };
    }

    const isOpen = oh.getState(now);
    let nextChange: Date | undefined;
    try {
      const maxDate = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
      nextChange = oh.getNextChange(now, maxDate);
    } catch {
      nextChange = undefined;
    }

    return {
      openStatus: isOpen ? 'open' : 'closed',
      nextChange,
    };
  } catch {
    return { openStatus: 'unknown' };
  }
}

function formatAddress(
  street: string | undefined,
  housenumber: string | undefined
): string | undefined {
  if (street && housenumber) return `${housenumber} ${street}`;
  if (street) return street;
  return undefined;
}

function getTagFiltersForScope(scope: FetchScope): {
  amenities: string[];
  shops: string[];
  includeLeisureDance: boolean;
} {
  switch (scope) {
    case 'bars':
      return { amenities: ['bar', 'pub', 'biergarten'], shops: [], includeLeisureDance: false };
    case 'dance':
      return {
        amenities: ['nightclub', 'bar'],
        shops: [],
        includeLeisureDance: true,
      };
    case 'alcohol':
      return {
        amenities: ['bar', 'pub', 'biergarten'],
        shops: ['alcohol', 'convenience', 'kiosk', 'supermarket'],
        includeLeisureDance: false,
      };
    case 'all':
    default:
      return {
        amenities: ['bar', 'pub', 'biergarten', 'nightclub'],
        shops: ['alcohol', 'convenience', 'kiosk', 'supermarket'],
        includeLeisureDance: true,
      };
  }
}

function buildOverpassQuery(
  lat: number,
  lon: number,
  radiusMeters: number,
  scope: FetchScope
): string {
  const r = Math.round(radiusMeters);
  const { amenities, shops, includeLeisureDance } = getTagFiltersForScope(scope);

  const lines: string[] = [];
  for (const val of amenities) {
    lines.push(`  node["amenity"="${val}"](around:${r},${lat},${lon});`);
    lines.push(`  way["amenity"="${val}"](around:${r},${lat},${lon});`);
  }
  for (const val of shops) {
    lines.push(`  node["shop"="${val}"](around:${r},${lat},${lon});`);
    lines.push(`  way["shop"="${val}"](around:${r},${lat},${lon});`);
  }
  if (includeLeisureDance) {
    lines.push(`  node["leisure"="dance"](around:${r},${lat},${lon});`);
    lines.push(`  way["leisure"="dance"](around:${r},${lat},${lon});`);
  }

  return `
[out:json][timeout:14];
(
${lines.join('\n')}
);
out center tags;
`.trim();
}

function buildQLeverQuery(
  lat: number,
  lon: number,
  radiusMeters: number,
  scope: FetchScope
): string {
  const radiusKm = (radiusMeters / 1000).toFixed(2);
  const limit = 4000;
  const { amenities, shops, includeLeisureDance } = getTagFiltersForScope(scope);

  const branches: string[] = [];
  if (amenities.length > 0) {
    const vals = amenities.map((v) => `"${v}"`).join(' ');
    branches.push(`{
    ?osm osmkey:amenity ?amenity .
    VALUES ?amenity { ${vals} }
  }`);
  }
  if (shops.length > 0) {
    const vals = shops.map((v) => `"${v}"`).join(' ');
    branches.push(`{
    ?osm osmkey:shop ?shop .
    VALUES ?shop { ${vals} }
  }`);
  }
  if (includeLeisureDance) {
    branches.push(`{
    ?osm osmkey:leisure ?leisure .
    VALUES ?leisure { "dance" }
  }`);
  }

  const filterClause = branches.join(' UNION ');

  return `
PREFIX osmkey: <https://www.openstreetmap.org/wiki/Key:>
PREFIX geo: <http://www.opengis.net/ont/geosparql#>
PREFIX geof: <http://www.opengis.net/def/function/geosparql/>
SELECT ?osm ?name ?altName ?brand ?website ?amenity ?leisure ?shop ?oh ?street ?housenumber ?barTag ?cuisine ?drinkAlcohol ?drinkBeer ?drinkCraftBeer ?drinkDraftBeer ?drinkWine ?brewery ?microbrewery ?dance ?dancefloor ?nightclubTag ?description ?musicGenre ?wkt WHERE {
  ?osm geo:hasGeometry/geo:asWKT ?wkt .
  FILTER(geof:distance(?wkt, "POINT(${lon} ${lat})"^^geo:wktLiteral) <= ${radiusKm})
  ${filterClause}
  OPTIONAL { ?osm osmkey:name ?name . }
  OPTIONAL { ?osm osmkey:alt_name ?altName . }
  OPTIONAL { ?osm osmkey:brand ?brand . }
  OPTIONAL { ?osm osmkey:website ?website . }
  OPTIONAL { ?osm osmkey:opening_hours ?oh . }
  OPTIONAL { ?osm osmkey:addr:street ?street . }
  OPTIONAL { ?osm osmkey:addr:housenumber ?housenumber . }
  OPTIONAL { ?osm osmkey:bar ?barTag . }
  OPTIONAL { ?osm osmkey:cuisine ?cuisine . }
  OPTIONAL { ?osm <https://www.openstreetmap.org/wiki/Key:drink:alcohol> ?drinkAlcohol . }
  OPTIONAL { ?osm <https://www.openstreetmap.org/wiki/Key:drink:beer> ?drinkBeer . }
  OPTIONAL { ?osm <https://www.openstreetmap.org/wiki/Key:drink:craft_beer> ?drinkCraftBeer . }
  OPTIONAL { ?osm <https://www.openstreetmap.org/wiki/Key:drink:draft_beer> ?drinkDraftBeer . }
  OPTIONAL { ?osm <https://www.openstreetmap.org/wiki/Key:drink:wine> ?drinkWine . }
  OPTIONAL { ?osm osmkey:brewery ?brewery . }
  OPTIONAL { ?osm osmkey:microbrewery ?microbrewery . }
  OPTIONAL { ?osm osmkey:dance ?dance . }
  OPTIONAL { ?osm osmkey:dancefloor ?dancefloor . }
  OPTIONAL { ?osm osmkey:nightclub ?nightclubTag . }
  OPTIONAL { ?osm osmkey:description ?description . }
  OPTIONAL { ?osm osmkey:music_genre ?musicGenre . }
}
LIMIT ${limit}
`.trim();
}

function parseWktCentroid(wkt: string): { lat: number; lon: number } | null {
  const pairRegex = /(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/g;
  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let count = 0;

  for (const match of wkt.matchAll(pairRegex)) {
    const lon = Number.parseFloat(match[1]);
    const lat = Number.parseFloat(match[2]);
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) continue;
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    count++;
  }

  if (count === 0) return null;
  return {
    lat: (minLat + maxLat) / 2,
    lon: (minLon + maxLon) / 2,
  };
}

function combineSignals(parentSignal: AbortSignal | undefined, timeoutMs: number): {
  signal: AbortSignal;
  cleanup: () => void;
  abort: () => void;
} {
  const controller = new AbortController();
  const timer = window.setTimeout(
    () => controller.abort(new Error('Request timed out')),
    timeoutMs
  );

  const onParentAbort = () => controller.abort(parentSignal?.reason);
  if (parentSignal) {
    if (parentSignal.aborted) {
      controller.abort(parentSignal.reason);
    } else {
      parentSignal.addEventListener('abort', onParentAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    abort: () => controller.abort(),
    cleanup: () => {
      window.clearTimeout(timer);
      parentSignal?.removeEventListener('abort', onParentAbort);
    },
  };
}

async function fetchFromOverpassEndpoint(
  endpoint: string,
  query: string,
  timeoutMs: number,
  parentSignal?: AbortSignal
): Promise<RawVenueRecord[]> {
  const { signal, cleanup } = combineSignals(parentSignal, timeoutMs);
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
      },
      body: `data=${encodeURIComponent(query)}`,
      signal,
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const rawText = await response.text();
    const trimmed = rawText.trim();
    if (!trimmed.startsWith('{')) {
      throw new Error('Non-JSON response');
    }

    const data = JSON.parse(trimmed) as OverpassResponse;
    if (data.error) {
      throw new Error(data.error);
    }
    if (!data || !Array.isArray(data.elements)) {
      throw new Error(data?.remark || 'Malformed Overpass response');
    }

    const records: RawVenueRecord[] = [];
    for (const el of data.elements) {
      const elLat = el.lat ?? el.center?.lat;
      const elLon = el.lon ?? el.center?.lon;
      if (typeof elLat !== 'number' || typeof elLon !== 'number') continue;
      const tags = el.tags ?? {};

      const classification = resolveVenueClassification(
        tags.amenity,
        tags.shop,
        tags.leisure,
        {
          name: tags.name,
          altName: tags.alt_name,
          website: tags.website ?? tags['contact:website'],
          barTag: tags.bar,
          cuisine: tags.cuisine,
          drinkAlcohol: tags['drink:alcohol'],
          drinkBeer: tags['drink:beer'],
          drinkCraftBeer: tags['drink:craft_beer'],
          drinkDraftBeer: tags['drink:draft_beer'],
          drinkDraughtBeer: tags['drink:draught_beer'],
          drinkWine: tags['drink:wine'],
          brewery: tags.brewery,
          microbrewery: tags.microbrewery,
          dance: tags.dance,
          dancefloor: tags.dancefloor,
          nightclubTag: tags.nightclub,
          description: tags.description ?? tags.note,
          musicGenre: tags.music_genre ?? tags.music,
          realAle: tags.real_ale,
          cask: tags.cask,
        }
      );

      if (!classification) continue;

      const name =
        tags.name?.trim() ||
        tags['name:en']?.trim() ||
        tags.brand?.trim() ||
        `Unnamed ${classification.venueTypeLabel}`;

      records.push({
        id: `${el.type}:${el.id}`,
        name,
        amenity: classification.amenity,
        shop: classification.shop,
        venueTypeLabel: classification.venueTypeLabel,
        categories: classification.categories,
        lat: elLat,
        lon: elLon,
        openingHoursRaw: tags.opening_hours,
        address: formatAddress(tags['addr:street'], tags['addr:housenumber']),
      });
    }
    return records;
  } finally {
    cleanup();
  }
}

async function fetchFromQLever(
  lat: number,
  lon: number,
  radiusMeters: number,
  scope: FetchScope,
  timeoutMs: number,
  parentSignal?: AbortSignal
): Promise<RawVenueRecord[]> {
  const { signal, cleanup } = combineSignals(parentSignal, timeoutMs);
  try {
    const sparql = buildQLeverQuery(lat, lon, radiusMeters, scope);
    let response = await fetch(QLEVER_OSM_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/sparql-results+json',
      },
      body: `query=${encodeURIComponent(sparql)}`,
      signal,
    });

    if (
      (response.status === 429 || response.status === 503 || response.status === 504) &&
      !signal.aborted
    ) {
      await new Promise<void>((resolve, reject) => {
        const timer = window.setTimeout(resolve, 1200);
        signal.addEventListener(
          'abort',
          () => {
            window.clearTimeout(timer);
            reject(new DOMException('Aborted', 'AbortError'));
          },
          { once: true }
        );
      });
      response = await fetch(QLEVER_OSM_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/sparql-results+json',
        },
        body: `query=${encodeURIComponent(sparql)}`,
        signal,
      });
    }

    if (!response.ok) {
      throw new Error(`QLever HTTP ${response.status}`);
    }

    const data = (await response.json()) as QLeverResponse;
    const bindings = data?.results?.bindings;
    if (!Array.isArray(bindings)) {
      throw new Error('Malformed QLever response');
    }

    const records: RawVenueRecord[] = [];
    for (const row of bindings) {
      const wkt = row.wkt?.value;
      const osmUri = row.osm?.value;
      if (!wkt || !osmUri) continue;

      const coords = parseWktCentroid(wkt);
      if (!coords) continue;

      const classification = resolveVenueClassification(
        row.amenity?.value,
        row.shop?.value,
        row.leisure?.value,
        {
          name: row.name?.value,
          altName: row.altName?.value,
          website: row.website?.value,
          barTag: row.barTag?.value,
          cuisine: row.cuisine?.value,
          drinkAlcohol: row.drinkAlcohol?.value,
          drinkBeer: row.drinkBeer?.value,
          drinkCraftBeer: row.drinkCraftBeer?.value,
          drinkDraftBeer: row.drinkDraftBeer?.value,
          drinkWine: row.drinkWine?.value,
          brewery: row.brewery?.value,
          microbrewery: row.microbrewery?.value,
          dance: row.dance?.value,
          dancefloor: row.dancefloor?.value,
          nightclubTag: row.nightclubTag?.value,
          description: row.description?.value,
          musicGenre: row.musicGenre?.value,
        }
      );

      if (!classification) continue;

      const idParts = osmUri.split('/').slice(-2).join(':');
      records.push({
        id: idParts || osmUri,
        name:
          row.name?.value?.trim() ||
          row.brand?.value?.trim() ||
          `Unnamed ${classification.venueTypeLabel}`,
        amenity: classification.amenity,
        shop: classification.shop,
        venueTypeLabel: classification.venueTypeLabel,
        categories: classification.categories,
        lat: coords.lat,
        lon: coords.lon,
        openingHoursRaw: row.oh?.value,
        address: formatAddress(row.street?.value, row.housenumber?.value),
      });
    }
    return records;
  } finally {
    cleanup();
  }
}

async function fetchRawVenues(
  lat: number,
  lon: number,
  radiusMeters: number,
  scope: FetchScope,
  parentSignal?: AbortSignal
): Promise<RawVenueRecord[]> {
  const overpassQuery = buildOverpassQuery(lat, lon, radiusMeters, scope);

  const overpassRaceController = new AbortController();
  const qleverRaceController = new AbortController();

  const onParentAbort = () => {
    overpassRaceController.abort(parentSignal?.reason);
    qleverRaceController.abort(parentSignal?.reason);
  };

  if (parentSignal) {
    if (parentSignal.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    parentSignal.addEventListener('abort', onParentAbort, { once: true });
  }

  try {
    const primaryOverpassPromise = fetchFromOverpassEndpoint(
      PRIMARY_OVERPASS,
      overpassQuery,
      8000,
      overpassRaceController.signal
    ).then((res) => {
      qleverRaceController.abort();
      return res;
    });

    const qleverPromise = fetchFromQLever(
      lat,
      lon,
      radiusMeters,
      scope,
      14000,
      qleverRaceController.signal
    ).then((res) => {
      overpassRaceController.abort();
      return res;
    });

    try {
      return await Promise.any([primaryOverpassPromise, qleverPromise]);
    } catch {
      if (parentSignal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
    }

    let lastError: Error | null = null;
    for (const endpoint of FALLBACK_OVERPASS_ENDPOINTS) {
      try {
        return await fetchFromOverpassEndpoint(
          endpoint,
          overpassQuery,
          5000,
          parentSignal
        );
      } catch (err) {
        if (parentSignal?.aborted) throw err;
        lastError = err instanceof Error ? err : new Error('Mirror failed');
      }
    }

    throw new Error(
      lastError
        ? `OpenStreetMap servers are currently busy (${lastError.message}). Tap Refresh to retry.`
        : 'Unable to reach OpenStreetMap servers. Tap Refresh to retry.'
    );
  } finally {
    parentSignal?.removeEventListener('abort', onParentAbort);
  }
}

function readCacheStore(): CachedCell[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CACHE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CachedCell[]) : [];
  } catch {
    return [];
  }
}

function writeCacheStore(cells: CachedCell[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(cells));
  } catch {
    // Ignore storage quota issues
  }
}

function saveToSpatialCache(
  lat: number,
  lon: number,
  radiusMeters: number,
  scope: FetchScope,
  records: RawVenueRecord[],
  fetchedAt: number
): void {
  const existing = readCacheStore().filter(
    (c) =>
      !(
        c.scope === scope &&
        c.radiusMeters === radiusMeters &&
        haversineDistanceMeters(c.lat, c.lon, lat, lon) < 120
      )
  );
  const next: CachedCell[] = [
    { lat, lon, radiusMeters, scope, fetchedAt, records },
    ...existing,
  ].slice(0, CACHE_MAX_ENTRIES);
  writeCacheStore(next);
}

function buildBarPlacesFromRecords(
  records: RawVenueRecord[],
  lat: number,
  lon: number,
  now: Date
): BarPlace[] {
  const byId = new Map<string, RawVenueRecord>();
  for (const rec of records) {
    const existing = byId.get(rec.id);
    if (existing) {
      const mergedCategories = Array.from(
        new Set([...existing.categories, ...rec.categories])
      );
      byId.set(rec.id, {
        ...existing,
        amenity: existing.amenity ?? rec.amenity,
        shop: existing.shop ?? rec.shop,
        categories: mergedCategories,
      });
    } else {
      byId.set(rec.id, rec);
    }
  }

  const bars: BarPlace[] = [];
  for (const rec of byId.values()) {
    const distanceMeters = haversineDistanceMeters(lat, lon, rec.lat, rec.lon);
    const bearingDegrees = calculateBearingDegrees(lat, lon, rec.lat, rec.lon);
    const walkingMinutes = estimateWalkingMinutes(distanceMeters);
    const { openStatus, nextChange } = evaluateOpeningHours(
      rec.openingHoursRaw,
      rec.lat,
      rec.lon,
      now
    );

    bars.push({
      id: rec.id,
      name: rec.name,
      amenity: rec.amenity,
      shop: rec.shop,
      venueTypeLabel: rec.venueTypeLabel,
      categories: rec.categories,
      lat: rec.lat,
      lon: rec.lon,
      distanceMeters,
      bearingDegrees,
      walkingMinutes,
      openingHoursRaw: rec.openingHoursRaw,
      openStatus,
      nextChange,
      hoursEvaluatedAt: now.getTime(),
      address: rec.address,
    });
  }

  bars.sort((a, b) => a.distanceMeters - b.distanceMeters);
  return bars;
}

export function getCachedNearbyBars(
  lat: number,
  lon: number,
  radiusMeters: number,
  scope: FetchScope = 'all',
  maxAgeMs: number = CACHE_SOFT_TTL_MS
): FetchBarsResult | null {
  const nowMs = Date.now();
  const cells = readCacheStore();
  const match = cells
    .filter(
      (c) =>
        (c.scope === scope || c.scope === 'all') &&
        c.radiusMeters >= radiusMeters &&
        nowMs - c.fetchedAt <= maxAgeMs &&
        haversineDistanceMeters(c.lat, c.lon, lat, lon) <= 200
    )
    .sort((a, b) => b.fetchedAt - a.fetchedAt)[0];

  if (!match) return null;

  const filteredRecords =
    scope === 'all'
      ? match.records
      : match.records.filter((r) => r.categories.includes(scope));

  const bars = buildBarPlacesFromRecords(filteredRecords, lat, lon, new Date(nowMs));
  return {
    bars,
    radiusMeters: match.radiusMeters,
    fetchedAt: match.fetchedAt,
    fromCache: true,
  };
}

export function recomputeBarMetrics(
  bars: BarPlace[],
  userLat: number,
  userLon: number,
  now: Date = new Date()
): BarPlace[] {
  const nowMs = now.getTime();
  return bars
    .map((bar) => {
      const distanceMeters = haversineDistanceMeters(userLat, userLon, bar.lat, bar.lon);
      const bearingDegrees = calculateBearingDegrees(userLat, userLon, bar.lat, bar.lon);
      const walkingMinutes = estimateWalkingMinutes(distanceMeters);

      const nextChangeMs = bar.nextChange ? bar.nextChange.getTime() : null;
      const evaluatedAt = bar.hoursEvaluatedAt ?? 0;
      const needsHoursReeval =
        !bar.hoursEvaluatedAt ||
        (nextChangeMs !== null && nowMs >= nextChangeMs) ||
        (nextChangeMs === null && Boolean(bar.openingHoursRaw) && nowMs - evaluatedAt >= 60_000);

      if (!needsHoursReeval) {
        return {
          ...bar,
          distanceMeters,
          bearingDegrees,
          walkingMinutes,
        };
      }

      const { openStatus, nextChange } = evaluateOpeningHours(
        bar.openingHoursRaw,
        bar.lat,
        bar.lon,
        now
      );
      return {
        ...bar,
        distanceMeters,
        bearingDegrees,
        walkingMinutes,
        openStatus,
        nextChange,
        hoursEvaluatedAt: nowMs,
      };
    })
    .sort((a, b) => a.distanceMeters - b.distanceMeters);
}

export function mergeVenueLists(
  existing: BarPlace[],
  incoming: BarPlace[],
  userLat: number,
  userLon: number,
  now: Date = new Date()
): BarPlace[] {
  const byId = new Map<string, BarPlace>();
  for (const item of existing) {
    byId.set(item.id, item);
  }
  for (const item of incoming) {
    const prev = byId.get(item.id);
    if (prev) {
      const mergedCategories = Array.from(
        new Set([...prev.categories, ...item.categories])
      );
      byId.set(item.id, {
        ...prev,
        ...item,
        categories: mergedCategories,
      });
    } else {
      byId.set(item.id, item);
    }
  }
  return recomputeBarMetrics(Array.from(byId.values()), userLat, userLon, now);
}

export async function fetchNearbyBars(
  lat: number,
  lon: number,
  radiusMeters: number,
  signal?: AbortSignal,
  scope: FetchScope = 'all'
): Promise<FetchBarsResult> {
  try {
    const records = await fetchRawVenues(lat, lon, radiusMeters, scope, signal);
    const now = new Date();
    const fetchedAt = now.getTime();
    saveToSpatialCache(lat, lon, radiusMeters, scope, records, fetchedAt);

    return {
      bars: buildBarPlacesFromRecords(records, lat, lon, now),
      radiusMeters,
      fetchedAt,
      fromCache: false,
    };
  } catch (err) {
    if (signal?.aborted) {
      throw err;
    }
    const offlineFallback = getCachedNearbyBars(
      lat,
      lon,
      radiusMeters,
      scope,
      CACHE_OFFLINE_MAX_AGE_MS
    );
    if (offlineFallback) {
      return offlineFallback;
    }
    throw err;
  }
}
