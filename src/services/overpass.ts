import OpeningHours from 'opening_hours';
import type { BarPlace, FetchBarsResult, OpenStatus } from '../types';
import {
  calculateBearingDegrees,
  estimateWalkingMinutes,
  haversineDistanceMeters,
} from '../utils/geo';

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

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
  elements: OverpassElement[];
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

function formatAddress(tags: Record<string, string>): string | undefined {
  const street = tags['addr:street'];
  const number = tags['addr:housenumber'];
  if (street && number) return `${number} ${street}`;
  if (street) return street;
  return undefined;
}

function buildOverpassQuery(lat: number, lon: number, radiusMeters: number): string {
  return `
[out:json][timeout:20];
(
  node["amenity"~"^(bar|pub)$"](around:${Math.round(radiusMeters)},${lat},${lon});
  way["amenity"~"^(bar|pub)$"](around:${Math.round(radiusMeters)},${lat},${lon});
);
out center tags;
`.trim();
}

async function queryOverpass(
  query: string,
  signal?: AbortSignal
): Promise<OverpassResponse> {
  let lastError: Error | null = null;

  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8',
          Accept: 'application/json',
        },
        body: `data=${encodeURIComponent(query)}`,
        signal,
      });

      if (!response.ok) {
        throw new Error(`Overpass mirror returned HTTP ${response.status}`);
      }

      const rawText = await response.text();
      const trimmed = rawText.trim();
      if (!trimmed.startsWith('{')) {
        throw new Error('Overpass mirror returned a non-JSON response');
      }

      const data = JSON.parse(trimmed) as OverpassResponse & { remark?: string };
      if (!data || !Array.isArray(data.elements)) {
        throw new Error(data?.remark || 'Malformed Overpass response');
      }
      return data;
    } catch (err) {
      if (signal?.aborted) {
        throw err;
      }
      lastError = err instanceof Error ? err : new Error('Failed to fetch bars');
    }
  }

  throw new Error(
    lastError
      ? `OpenStreetMap Overpass servers are busy (${lastError.message}). Tap Refresh to retry.`
      : 'Unable to reach OpenStreetMap Overpass servers. Tap Refresh to retry.'
  );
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
  const query = buildOverpassQuery(lat, lon, radiusMeters);
  const data = await queryOverpass(query, signal);
  const now = new Date();

  const seen = new Set<string>();
  const bars: BarPlace[] = [];

  for (const el of data.elements) {
    const elLat = el.lat ?? el.center?.lat;
    const elLon = el.lon ?? el.center?.lon;
    if (typeof elLat !== 'number' || typeof elLon !== 'number') continue;

    const tags = el.tags ?? {};
    const amenity = tags.amenity ?? 'bar';
    const uid = `${el.type}:${el.id}`;
    if (seen.has(uid)) continue;
    seen.add(uid);

    const name =
      tags.name?.trim() ||
      tags['name:en']?.trim() ||
      (amenity === 'pub' ? 'Unnamed Pub' : 'Unnamed Bar');

    const distanceMeters = haversineDistanceMeters(lat, lon, elLat, elLon);
    const bearingDegrees = calculateBearingDegrees(lat, lon, elLat, elLon);
    const walkingMinutes = estimateWalkingMinutes(distanceMeters);
    const openingHoursRaw = tags.opening_hours;
    const { openStatus, nextChange } = evaluateOpeningHours(
      openingHoursRaw,
      elLat,
      elLon,
      now
    );

    bars.push({
      id: uid,
      name,
      amenity,
      lat: elLat,
      lon: elLon,
      distanceMeters,
      bearingDegrees,
      walkingMinutes,
      openingHoursRaw,
      openStatus,
      nextChange,
      address: formatAddress(tags),
    });
  }

  bars.sort((a, b) => a.distanceMeters - b.distanceMeters);

  return {
    bars,
    radiusMeters,
    fetchedAt: Date.now(),
  };
}
