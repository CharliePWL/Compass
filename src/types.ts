export type OpenStatus = 'open' | 'closed' | 'unknown';

export interface Coordinates {
  lat: number;
  lon: number;
  accuracy?: number;
}

export interface BarPlace {
  id: string;
  name: string;
  amenity: string;
  lat: number;
  lon: number;
  distanceMeters: number;
  bearingDegrees: number;
  walkingMinutes: number;
  openingHoursRaw?: string;
  openStatus: OpenStatus;
  nextChange?: Date;
  address?: string;
}

export interface FetchBarsResult {
  bars: BarPlace[];
  radiusMeters: number;
  fetchedAt: number;
}
