import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { DEMO_PRESETS } from '../constants/presets';
import type { CompassSource } from '../hooks/useCompass';
import type { BarPlace, Coordinates, ThemeMode } from '../types';
import { normalizeDegrees } from '../utils/geo';

interface DebugDrawerProps {
  open: boolean;
  onClose: () => void;
  demoEnabled: boolean;
  onToggleDemo: (enabled: boolean) => void;
  demoCoords: Coordinates;
  onChangeDemoCoords: (coords: Coordinates) => void;
  demoHeading: number;
  onChangeDemoHeading: (heading: number) => void;
  liveCoords: Coordinates | null;
  activeHeading: number | null;
  compassSource: CompassSource;
  targetBar: BarPlace | null;
  searchRadiusMeters: number;
  totalFetched: number;
  categoryCount: number;
  openCount: number;
  lastCheckedAt: number | null;
  lastFetchedAt: number | null;
  movedSinceFetchMeters: number | null;
  isManualLocked: boolean;
  lockRemainingSeconds: number;
  theme: ThemeMode;
  onToggleTheme: () => void;
}

const EARTH_M_PER_DEG_LAT = 111320;

function formatClock(ts: number | null): string {
  if (!ts) return '—';
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export function DebugDrawer({
  open,
  onClose,
  demoEnabled,
  onToggleDemo,
  demoCoords,
  onChangeDemoCoords,
  demoHeading,
  onChangeDemoHeading,
  liveCoords,
  activeHeading,
  compassSource,
  targetBar,
  searchRadiusMeters,
  totalFetched,
  categoryCount,
  openCount,
  lastCheckedAt,
  lastFetchedAt,
  movedSinceFetchMeters,
  isManualLocked,
  lockRemainingSeconds,
  theme,
  onToggleTheme,
}: DebugDrawerProps) {
  const [latInput, setLatInput] = useState(() => demoCoords.lat.toFixed(5));
  const [lonInput, setLonInput] = useState(() => demoCoords.lon.toFixed(5));
  const [prevCoords, setPrevCoords] = useState(demoCoords);
  const [autoSpin, setAutoSpin] = useState(false);
  const [stepMeters, setStepMeters] = useState<100 | 250>(100);

  if (prevCoords.lat !== demoCoords.lat || prevCoords.lon !== demoCoords.lon) {
    setPrevCoords(demoCoords);
    setLatInput(demoCoords.lat.toFixed(5));
    setLonInput(demoCoords.lon.toFixed(5));
  }

  useEffect(() => {
    if (!autoSpin || !demoEnabled) return;
    const id = window.setInterval(() => {
      onChangeDemoHeading(normalizeDegrees(demoHeading + 3));
    }, 60);
    return () => window.clearInterval(id);
  }, [autoSpin, demoEnabled, demoHeading, onChangeDemoHeading]);

  if (!open) return null;

  const isNight = theme === 'night';
  const surfaceCard = isNight
    ? 'border-white/[0.08] bg-[#171A21]'
    : 'border-black/[0.06] bg-white';
  const subtlePill = isNight
    ? 'border-white/[0.08] bg-[#111317] text-[#F3F3F1] hover:bg-[#232730]'
    : 'border-black/[0.06] bg-[#F3F3F1] text-[#111317] hover:bg-[#E7E7E4]';
  const mutedText = isNight ? 'text-[#8E929B]' : 'text-[#6E7178]';
  const primaryText = isNight ? 'text-[#F3F3F1]' : 'text-[#111317]';

  const handleApplyCoords = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedLat = Number.parseFloat(latInput);
    const parsedLon = Number.parseFloat(lonInput);
    if (
      Number.isFinite(parsedLat) &&
      Number.isFinite(parsedLon) &&
      parsedLat >= -90 &&
      parsedLat <= 90 &&
      parsedLon >= -180 &&
      parsedLon <= 180
    ) {
      if (!demoEnabled) onToggleDemo(true);
      onChangeDemoCoords({ lat: parsedLat, lon: parsedLon, accuracy: 5 });
    }
  };

  const handleStep = (dNorthMeters: number, dEastMeters: number) => {
    if (!demoEnabled) onToggleDemo(true);
    const dLat = dNorthMeters / EARTH_M_PER_DEG_LAT;
    const cosLat = Math.max(0.1, Math.cos((demoCoords.lat * Math.PI) / 180));
    const dLon = dEastMeters / (EARTH_M_PER_DEG_LAT * cosLat);
    onChangeDemoCoords({
      lat: Number((demoCoords.lat + dLat).toFixed(6)),
      lon: Number((demoCoords.lon + dLon).toFixed(6)),
      accuracy: 5,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#090A0D]/70 p-0 sm:p-4">
      <div
        className={`w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-t-[28px] sm:rounded-[28px] border p-5 safe-pb ${
          isNight
            ? 'border-white/10 bg-[#111317] text-[#F3F3F1]'
            : 'border-black/[0.08] bg-[#F3F3F1] text-[#111317]'
        }`}
      >
        {/* Header */}
        <div
          className={`flex items-center justify-between border-b pb-3 ${
            isNight ? 'border-white/[0.08]' : 'border-black/[0.06]'
          }`}
        >
          <h2 className={`text-base font-semibold ${primaryText}`}>
            Demo &amp; Diagnostics
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close debug drawer"
            className={`flex h-8 w-8 items-center justify-center rounded-full border cursor-pointer ${
              isNight
                ? 'border-white/10 bg-[#171A21] text-[#F3F3F1] hover:bg-[#232730]'
                : 'border-black/[0.07] bg-white text-[#111317] hover:bg-[#EAEAE6]'
            }`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Demo Mode Toggle */}
        <div
          className={`mt-3.5 flex items-center justify-between rounded-[20px] border px-4 py-3 ${surfaceCard}`}
        >
          <div>
            <div className={`text-sm font-semibold ${primaryText}`}>
              Simulate GPS &amp; Compass
            </div>
            <div className={`text-xs ${mutedText}`}>
              Override sensors for testing
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={demoEnabled}
            onClick={() => {
              const next = !demoEnabled;
              if (!next) setAutoSpin(false);
              onToggleDemo(next);
            }}
            className={`relative h-6 w-11 shrink-0 rounded-full transition-colors cursor-pointer ${
              demoEnabled ? 'bg-[#FF3B30]' : isNight ? 'bg-[#363A44]' : 'bg-[#D6D7DA]'
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white transition-transform ${
                demoEnabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {/* Simulated Heading Slider */}
        <div className={`mt-2.5 rounded-[20px] border p-4 ${surfaceCard}`}>
          <div className="flex items-center justify-between">
            <label
              htmlFor="demo-heading-slider"
              className={`text-xs font-medium ${mutedText}`}
            >
              Simulated Heading
            </label>
            <span
              className={`font-mono text-sm font-semibold tabular-nums ${primaryText}`}
            >
              {Math.round(demoHeading)}°
            </span>
          </div>

          <input
            id="demo-heading-slider"
            type="range"
            min={0}
            max={359}
            step={1}
            value={Math.round(demoHeading)}
            onChange={(e) => {
              if (!demoEnabled) onToggleDemo(true);
              onChangeDemoHeading(Number(e.target.value));
            }}
            className="mt-2.5 w-full accent-[#FF3B30] cursor-pointer"
          />

          <div className="mt-2 flex items-center justify-between gap-1.5">
            {[
              { label: 'N 0°', val: 0 },
              { label: 'E 90°', val: 90 },
              { label: 'S 180°', val: 180 },
              { label: 'W 270°', val: 270 },
            ].map((btn) => (
              <button
                key={btn.val}
                type="button"
                onClick={() => {
                  if (!demoEnabled) onToggleDemo(true);
                  setAutoSpin(false);
                  onChangeDemoHeading(btn.val);
                }}
                className={`flex-1 rounded-full border py-1.5 font-mono text-[11px] cursor-pointer ${subtlePill}`}
              >
                {btn.label}
              </button>
            ))}

            <button
              type="button"
              onClick={() => {
                if (!demoEnabled) onToggleDemo(true);
                setAutoSpin((s) => !s);
              }}
              className={`rounded-full px-3 py-1.5 text-[11px] font-semibold cursor-pointer ${
                autoSpin
                  ? 'bg-[#FF3B30] text-white'
                  : `border ${subtlePill}`
              }`}
            >
              {autoSpin ? 'Stop' : 'Spin'}
            </button>
          </div>
        </div>

        {/* City Presets */}
        <div className="mt-3.5">
          <div className={`mb-1.5 text-xs font-medium ${mutedText}`}>
            City Presets
          </div>
          <div className="flex flex-wrap gap-1.5">
            {DEMO_PRESETS.map((preset) => {
              const isSelected =
                demoEnabled &&
                Math.abs(demoCoords.lat - preset.lat) < 0.0005 &&
                Math.abs(demoCoords.lon - preset.lon) < 0.0005;
              return (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() => {
                    if (!demoEnabled) onToggleDemo(true);
                    onChangeDemoCoords({
                      lat: preset.lat,
                      lon: preset.lon,
                      accuracy: 5,
                    });
                  }}
                  className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    isSelected
                      ? isNight
                        ? 'bg-[#F3F3F1] font-semibold text-[#111317]'
                        : 'bg-[#111317] font-semibold text-white'
                      : isNight
                        ? 'border border-white/[0.08] bg-[#171A21] text-[#9CA0A8] hover:text-[#F3F3F1]'
                        : 'border border-black/[0.06] bg-white text-[#555860] hover:text-[#111317]'
                  }`}
                >
                  {preset.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* Simulated Movement Stepper */}
        <div className={`mt-3 rounded-[20px] border p-3.5 ${surfaceCard}`}>
          <div className="flex items-center justify-between">
            <span className={`text-xs font-medium ${mutedText}`}>
              Move Simulated GPS
            </span>
            <div
              className={`flex rounded-full p-0.5 ${
                isNight ? 'bg-[#111317]' : 'bg-[#F3F3F1]'
              }`}
            >
              {([100, 250] as const).map((dist) => (
                <button
                  key={dist}
                  type="button"
                  onClick={() => setStepMeters(dist)}
                  className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] cursor-pointer ${
                    stepMeters === dist
                      ? isNight
                        ? 'bg-[#F3F3F1] text-[#111317] font-semibold'
                        : 'bg-[#111317] text-white font-semibold'
                      : mutedText
                  }`}
                >
                  {dist}m
                </button>
              ))}
            </div>
          </div>

          <div className="mt-2.5 grid grid-cols-4 gap-1.5">
            <button
              type="button"
              onClick={() => handleStep(stepMeters, 0)}
              className={`rounded-full border py-2 font-mono text-xs cursor-pointer ${subtlePill}`}
            >
              ↑ N
            </button>
            <button
              type="button"
              onClick={() => handleStep(-stepMeters, 0)}
              className={`rounded-full border py-2 font-mono text-xs cursor-pointer ${subtlePill}`}
            >
              ↓ S
            </button>
            <button
              type="button"
              onClick={() => handleStep(0, stepMeters)}
              className={`rounded-full border py-2 font-mono text-xs cursor-pointer ${subtlePill}`}
            >
              → E
            </button>
            <button
              type="button"
              onClick={() => handleStep(0, -stepMeters)}
              className={`rounded-full border py-2 font-mono text-xs cursor-pointer ${subtlePill}`}
            >
              ← W
            </button>
          </div>
        </div>

        {/* Custom Coordinates */}
        <form onSubmit={handleApplyCoords} className="mt-2.5 grid grid-cols-5 gap-1.5">
          <input
            type="text"
            aria-label="Simulated Latitude"
            value={latInput}
            onChange={(e) => setLatInput(e.target.value)}
            placeholder="Lat"
            className={`col-span-2 rounded-full border px-3.5 py-2 font-mono text-xs focus:outline-none ${
              isNight
                ? 'border-white/10 bg-[#171A21] text-[#F3F3F1] focus:border-white/40'
                : 'border-black/[0.08] bg-white text-[#111317] focus:border-[#111317]'
            }`}
          />
          <input
            type="text"
            aria-label="Simulated Longitude"
            value={lonInput}
            onChange={(e) => setLonInput(e.target.value)}
            placeholder="Lon"
            className={`col-span-2 rounded-full border px-3.5 py-2 font-mono text-xs focus:outline-none ${
              isNight
                ? 'border-white/10 bg-[#171A21] text-[#F3F3F1] focus:border-white/40'
                : 'border-black/[0.08] bg-white text-[#111317] focus:border-[#111317]'
            }`}
          />
          <button
            type="submit"
            className={`col-span-1 rounded-full text-xs font-semibold cursor-pointer ${
              isNight
                ? 'bg-[#F3F3F1] text-[#111317] hover:bg-white'
                : 'bg-[#111317] text-white hover:bg-[#272B33]'
            }`}
          >
            Set
          </button>
        </form>

        {/* Telemetry Readout */}
        <div
          className={`mt-3 rounded-[20px] border p-3.5 font-mono text-[11px] space-y-1.5 tabular-nums ${surfaceCard} ${mutedText}`}
        >
          <div className="flex justify-between">
            <span>Coords ({demoEnabled ? 'DEMO' : 'GPS'})</span>
            <span className={`font-medium ${primaryText}`}>
              {liveCoords
                ? `${liveCoords.lat.toFixed(5)}, ${liveCoords.lon.toFixed(5)}`
                : 'None'}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Heading ({compassSource})</span>
            <span className={`font-medium ${primaryText}`}>
              {activeHeading !== null ? `${activeHeading.toFixed(1)}°` : 'Unavailable'}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Target Bearing</span>
            <span className={`font-medium ${primaryText}`}>
              {targetBar ? `${targetBar.bearingDegrees.toFixed(1)}°` : '—'}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Venues</span>
            <span className={`font-medium ${primaryText}`}>
              {totalFetched} cached · {categoryCount} cat · {openCount} open (
              {(searchRadiusMeters / 1000).toFixed(1)} km)
            </span>
          </div>
          <div className="flex justify-between">
            <span>Last Check / API Sync</span>
            <span className={`font-medium ${primaryText}`}>
              {formatClock(lastCheckedAt)} / {formatClock(lastFetchedAt)}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Moved From Fetch</span>
            <span className={`font-medium ${primaryText}`}>
              {movedSinceFetchMeters !== null ? `${Math.round(movedSinceFetchMeters)} m` : '—'}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Target Lock</span>
            <span className={`font-medium ${primaryText}`}>
              {isManualLocked ? `MANUAL (${lockRemainingSeconds}s)` : 'AUTO (CLOSEST)'}
            </span>
          </div>
          <div className="flex items-center justify-between pt-1">
            <span>Theme Mode</span>
            <button
              type="button"
              onClick={onToggleTheme}
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold cursor-pointer ${subtlePill}`}
            >
              {theme === 'night' ? 'Night' : 'Light'} (Switch)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
