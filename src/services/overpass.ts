import OpeningHours from 'opening_hours';
import type { BarPlace, FetchBarsResult, OpenStatus } from '../types';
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

interface RawVenueRecord {
  id: string;
  name: string;
  amenity: string;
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
  amenity?: { value: string };
  oh?: { value: string };
  street?: { value: string };
  housenumber?: { value: string };
  wkt?: { value: string };
}

interface QLeverResponse {
  results?: {
    bindings?: QLeverBinding[];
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
      nextChange = oh.getNextChange(now);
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

function buildOverpassQuery(lat: number, lon: number, radiusMeters: number): string {
  const r = Math.round(radiusMeters);
  return `
[out:json][timeout:12];
(
  node["amenity"="bar"](around:${r},${lat},${lon});
  node["amenity"="pub"](around:${r},${lat},${lon});
  way["amenity"="bar"](around:${r},${lat},${lon});
  way["amenity"="pub"](around:${r},${lat},${lon});
);
out center tags;
`.trim();
}

function buildQLeverQuery(lat: number, lon: number, radiusMeters: number): string {
  const radiusKm = (radiusMeters / 1000).toFixed(2);
  const limit = radiusMeters > 2500 ? 2500 : 800;
  return `
PREFIX osmkey: <https://www.openstreetmap.org/wiki/Key:>
PREFIX geo: <http://www.opengis.net/ont/geosparql#>
PREFIX geof: <http://www.opengis.net/def/function/geosparql/>
SELECT ?osm ?name ?amenity ?oh ?street ?housenumber ?wkt WHERE {
  ?osm osmkey:amenity ?amenity .
  VALUES ?amenity { "bar" "pub" }
  ?osm geo:hasGeometry/geo:asWKT ?wkt .
  FILTER(geof:distance(?wkt, "POINT(${lon} ${lat})"^^geo:wktLiteral) <= ${radiusKm})
  OPTIONAL { ?osm osmkey:name ?name . }
  OPTIONAL { ?osm osmkey:opening_hours ?oh . }
  OPTIONAL { ?osm osmkey:addr:street ?street . }
  OPTIONAL { ?osm osmkey:addr:housenumber ?housenumber . }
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
  const timer = window.setTimeout(() => controller.abort(new Error('Request timed out')), timeoutMs);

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
      const amenity = tags.amenity ?? 'bar';
      records.push({
        id: `${el.type}:${el.id}`,
        name:
          tags.name?.trim() ||
          tags['name:en']?.trim() ||
          (amenity === 'pub' ? 'Unnamed Pub' : 'Unnamed Bar'),
        amenity,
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
  timeoutMs: number,
  parentSignal?: AbortSignal
): Promise<RawVenueRecord[]> {
  const { signal, cleanup } = combineSignals(parentSignal, timeoutMs);
  try {
    const sparql = buildQLeverQuery(lat, lon, radiusMeters);
    const response = await fetch(QLEVER_OSM_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/sparql-results+json',
      },
      body: `query=${encodeURIComponent(sparql)}`,
      signal,
    });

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

      const amenity = row.amenity?.value ?? 'bar';
      const idParts = osmUri.split('/').slice(-2).join(':');
      records.push({
        id: idParts || osmUri,
        name:
          row.name?.value?.trim() ||
          (amenity === 'pub' ? 'Unnamed Pub' : 'Unnamed Bar'),
        amenity,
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
  parentSignal?: AbortSignal
): Promise<RawVenueRecord[]> {
  const overpassQuery = buildOverpassQuery(lat, lon, radiusMeters);

  // Race primary Overpass and QLever OSM Planet so whichever is faster & healthy wins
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
      7000,
      overpassRaceController.signal
    ).then((res) => {
      qleverRaceController.abort();
      return res;
    });

    const qleverPromise = fetchFromQLever(
      lat,
      lon,
      radiusMeters,
      10000,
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

    // Fallback sequential Overpass mirrors if both primary sources failed
    let lastError: Error | null = null;
    for (const endpoint of FALLBACK_OVERPASS_ENDPOINTS) {
      try {
        return await fetchFromOverpassEndpoint(
          endpoint,
          overpassQuery,
          6500,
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

export function recomputeBarMetrics(
  bars: BarPlace[],
  userLat: number,
  userLon: number,
  now: Date = new Date()
): BarPlace[] {
  return bars
    .map((bar) => {
      const distanceMeters = haversineDistanceMeters(userLat, userLon, bar.lat, bar.lon);
      const bearingDegrees = calculateBearingDegrees(userLat, userLon, bar.lat, bar.lon);
      const walkingMinutes = estimateWalkingMinutes(distanceMeters);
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
      };
    })
    .sort((a, b) => a.distanceMeters - b.distanceMeters);
}

export async function fetchNearbyBars(
  lat: number,
  lon: number,
  radiusMeters: number,
  signal?: AbortSignal
): Promise<FetchBarsResult> {
  const records = await fetchRawVenues(lat, lon, radiusMeters, signal);
  const now = new Date();

  const seen = new Set<string>();
  const bars: BarPlace[] = [];

  for (const rec of records) {
    if (seen.has(rec.id)) continue;
    seen.add(rec.id);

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
      lat: rec.lat,
      lon: rec.lon,
      distanceMeters,
      bearingDegrees,
      walkingMinutes,
      openingHoursRaw: rec.openingHoursRaw,
      openStatus,
      nextChange,
      address: rec.address,
    });
  }

  bars.sort((a, b) => a.distanceMeters - b.distanceMeters);

  return {
    bars,
    radiusMeters,
    fetchedAt: Date.now(),
  };
}
