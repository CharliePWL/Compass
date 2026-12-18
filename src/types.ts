export type OpenStatus = 'open' | 'closed' | 'unknown';

export type VenueCategory = 'bars' | 'clubs' | 'alcohol';

export type ThemeMode = 'light' | 'night';

export interface Coordinates {
  lat: number;
  lon: number;
  accuracy?: number;
}

export interface BarPlace {
  id: string;
  name: string;
  amenity?: string;
  shop?: string;
  venueTypeLabel: string;
  categories: VenueCategory[];
  lat: number;
  lon: number;
  distanceMeters: number;
  bearingDegrees: number;
  walkingMinutes: number;
  openingHoursRaw?: string;
  openStatus: OpenStatus;
  nextChange?: Date;
  hoursEvaluatedAt?: number;
  address?: string;
}

export interface FetchBarsResult {
  bars: BarPlace[];
  radiusMeters: number;
  fetchedAt: number;
  fromCache?: boolean;
}
