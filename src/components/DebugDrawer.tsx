import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { DEMO_PRESETS } from '../constants/presets';
import type { BarPlace, Coordinates } from '../types';
import { normalizeDegrees } from '../utils/geo';
import type { CompassSource } from '../hooks/useCompass';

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
  openCount: number;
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
  openCount,
}: DebugDrawerProps) {
  const [latInput, setLatInput] = useState(() => demoCoords.lat.toFixed(5));
  const [lonInput, setLonInput] = useState(() => demoCoords.lon.toFixed(5));
  const [prevCoords, setPrevCoords] = useState(demoCoords);
  const [autoSpin, setAutoSpin] = useState(false);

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

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4">
      <div className="w-full max-w-md max-h-[88dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-white/[0.08] bg-[#13151a] p-5 safe-pb">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
          <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-200">
            Demo &amp; Diagnostics
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close debug drawer"
            className="rounded-lg p-1.5 text-zinc-500 hover:bg-white/[0.06] hover:text-zinc-200 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Demo Mode Toggle */}
        <div className="mt-4 flex items-center justify-between rounded-xl border border-white/[0.06] bg-[#181b21] px-4 py-3">
          <div>
            <div className="text-sm font-medium text-[#f4f4f2]">
              Simulate GPS &amp; Compass
            </div>
            <div className="text-xs text-zinc-500">
              Override sensors for desktop testing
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
              demoEnabled ? 'bg-[#e5a93c]' : 'bg-zinc-700'
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-[#0d0e11] transition-transform ${
                demoEnabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {/* Simulated Heading Slider */}
        <div className="mt-3 rounded-xl border border-white/[0.06] bg-[#181b21] p-4">
          <div className="flex items-center justify-between">
            <label
              htmlFor="demo-heading-slider"
              className="text-[11px] font-medium uppercase tracking-[0.12em] text-zinc-400"
            >
              Phone Heading
            </label>
            <span className="font-mono text-sm font-medium text-[#e5a93c] tabular-nums">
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
            className="mt-3 w-full accent-[#e5a93c] cursor-pointer"
          />

          <div className="mt-2.5 flex items-center justify-between gap-1.5">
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
                className="flex-1 rounded-lg border border-white/[0.08] bg-[#13151a] py-1.5 font-mono text-[11px] text-zinc-300 hover:border-white/20 hover:text-white cursor-pointer"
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
              className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium cursor-pointer ${
                autoSpin
                  ? 'border-[#e5a93c]/50 bg-[#e5a93c]/15 text-[#f0c46c]'
                  : 'border-white/[0.08] bg-[#13151a] text-zinc-300 hover:border-white/20'
              }`}
            >
              {autoSpin ? 'Stop' : 'Spin'}
            </button>
          </div>
        </div>

        {/* City Presets */}
        <div className="mt-4">
          <div className="mb-2 text-[11px] font-medium uppercase tracking-[0.12em] text-zinc-500">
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
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                    isSelected
                      ? 'border-[#e5a93c]/50 bg-[#e5a93c]/15 text-[#f0c46c]'
                      : 'border-white/[0.08] bg-[#181b21] text-zinc-300 hover:border-white/20'
                  }`}
                >
                  {preset.name}
                </button>
              );
            })}
          </div>
        </div>

        {/* Custom Coordinates */}
        <form onSubmit={handleApplyCoords} className="mt-3 grid grid-cols-5 gap-2">
          <input
            type="text"
            aria-label="Simulated Latitude"
            value={latInput}
            onChange={(e) => setLatInput(e.target.value)}
            placeholder="Lat"
            className="col-span-2 rounded-lg border border-white/[0.08] bg-[#181b21] px-3 py-2 font-mono text-xs text-zinc-200 focus:border-[#e5a93c]/60 focus:outline-none"
          />
          <input
            type="text"
            aria-label="Simulated Longitude"
            value={lonInput}
            onChange={(e) => setLonInput(e.target.value)}
            placeholder="Lon"
            className="col-span-2 rounded-lg border border-white/[0.08] bg-[#181b21] px-3 py-2 font-mono text-xs text-zinc-200 focus:border-[#e5a93c]/60 focus:outline-none"
          />
          <button
            type="submit"
            className="col-span-1 rounded-lg border border-white/[0.1] bg-[#f4f4f2] text-xs font-semibold text-[#0d0e11] hover:bg-white cursor-pointer"
          >
            Set
          </button>
        </form>

        {/* Telemetry Readout */}
        <div className="mt-4 rounded-xl border border-white/[0.06] bg-[#101216] p-3 font-mono text-[11px] text-zinc-500 space-y-1">
          <div className="flex justify-between">
            <span>Coords ({demoEnabled ? 'DEMO' : 'GPS'}):</span>
            <span className="text-zinc-300">
              {liveCoords
                ? `${liveCoords.lat.toFixed(5)}, ${liveCoords.lon.toFixed(5)}`
                : 'None'}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Heading ({compassSource}):</span>
            <span className="text-zinc-300">
              {activeHeading !== null ? `${activeHeading.toFixed(1)}°` : 'Unavailable'}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Target Bearing:</span>
            <span className="text-[#e5a93c]">
              {targetBar ? `${targetBar.bearingDegrees.toFixed(1)}°` : '—'}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Overpass:</span>
            <span className="text-zinc-300">
              {totalFetched} total · {openCount} open ({(searchRadiusMeters / 1000).toFixed(1)} km)
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
