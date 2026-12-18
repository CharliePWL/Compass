export interface DemoPreset {
  name: string;
  lat: number;
  lon: number;
}

export const DEMO_PRESETS: DemoPreset[] = [
  { name: 'London · Soho', lat: 51.5136, lon: -0.1365 },
  { name: 'Aarhus · Center', lat: 56.1572, lon: 10.2107 },
  { name: 'Copenhagen · Vesterbro', lat: 55.6716, lon: 12.5567 },
  { name: 'NYC · East Village', lat: 40.7265, lon: -73.9866 },
  { name: 'Berlin · Kreuzberg', lat: 52.4996, lon: 13.4215 },
  { name: 'Tokyo · Shibuya', lat: 35.6595, lon: 139.7004 },
  { name: 'Paris · Le Marais', lat: 48.8575, lon: 2.3584 },
];
