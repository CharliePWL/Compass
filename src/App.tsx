import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, RefreshCw, SlidersHorizontal } from 'lucide-react';
import { BarInfoCard } from './components/BarInfoCard';
import { CompassDial } from './components/CompassDial';
import { DebugDrawer } from './components/DebugDrawer';
import { OnboardingGate } from './components/OnboardingGate';
import { DEMO_PRESETS } from './constants/presets';
import { useCompass } from './hooks/useCompass';
import { useGeolocation } from './hooks/useGeolocation';
import { fetchNearbyBars, recomputeBarMetrics } from './services/overpass';
import type { BarPlace, Coordinates } from './types';
import { getMapsUrl, haversineDistanceMeters } from './utils/geo';

const INITIAL_RADIUS_M = 1500;
const EXPANDED_RADIUS_M = 5000;
const REFETCH_DISTANCE_THRESHOLD_M = 80;

export default function App() {
  const [hasStarted, setHasStarted] = useState(false);
  const [openOnly, setOpenOnly] = useState(true);
  const [selectedIndex, setSelectedIndex] = useState(0);

  // Desktop Demo / Debug state
  const [debugOpen, setDebugOpen] = useState(false);
  const [demoEnabled, setDemoEnabled] = useState(false);
  const [demoCoords, setDemoCoords] = useState<Coordinates>({
    lat: DEMO_PRESETS[0].lat,
    lon: DEMO_PRESETS[0].lon,
    accuracy: 5,
  });
  const [demoHeading, setDemoHeading] = useState(0);

  // Bars & Overpass fetch state
  const [bars, setBars] = useState<BarPlace[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [searchRadiusMeters, setSearchRadiusMeters] = useState(INITIAL_RADIUS_M);

  const lastFetchRef = useRef<{ lat: number; lon: number; radius: number } | null>(
    null
  );
  const abortRef = useRef<AbortController | null>(null);

  const { coords, status: geoStatus, error: geoError, startTracking } =
    useGeolocation({
      demoCoords: demoEnabled ? demoCoords : null,
    });

  const {
    heading,
    source: compassSource,
    permission: compassPermission,
    requestPermission,
  } = useCompass({
    demoHeading: demoEnabled ? demoHeading : null,
  });

  const runFetch = useCallback(
    async (lat: number, lon: number, radius: number) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setIsLoading(true);
      setFetchError(null);
      setSearchRadiusMeters(radius);

      try {
        const result = await fetchNearbyBars(lat, lon, radius, controller.signal);
        if (controller.signal.aborted) return;

        lastFetchRef.current = { lat, lon, radius };
        setBars(result.bars);
        setSelectedIndex(0);
      } catch (err) {
        if (controller.signal.aborted) return;
        const msg =
          err instanceof Error ? err.message : 'Unable to fetch nearby bars.';
        setFetchError(msg);
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    },
    []
  );

  // Trigger initial fetch or refetch when user moves significantly
  useEffect(() => {
    if (!hasStarted || !coords) return;

    const last = lastFetchRef.current;
    if (!last) {
      void runFetch(coords.lat, coords.lon, INITIAL_RADIUS_M);
      return;
    }

    const movedMeters = haversineDistanceMeters(
      last.lat,
      last.lon,
      coords.lat,
      coords.lon
    );

    if (movedMeters >= REFETCH_DISTANCE_THRESHOLD_M) {
      void runFetch(coords.lat, coords.lon, INITIAL_RADIUS_M);
    } else {
      setBars((prev) => recomputeBarMetrics(prev, coords.lat, coords.lon));
    }
  }, [hasStarted, coords, runFetch]);

  // Periodically re-evaluate opening_hours every 30s
  useEffect(() => {
    if (!hasStarted || !coords) return;
    const id = window.setInterval(() => {
      setBars((prev) => recomputeBarMetrics(prev, coords.lat, coords.lon));
    }, 30000);
    return () => window.clearInterval(id);
  }, [hasStarted, coords]);

  const openBars = useMemo(
    () => bars.filter((b) => b.openStatus === 'open'),
    [bars]
  );

  // Automatically expand radius from 1.5 km to 5 km if Open Only yields 0 open bars
  useEffect(() => {
    if (
      !hasStarted ||
      !coords ||
      !openOnly ||
      isLoading ||
      fetchError ||
      searchRadiusMeters >= EXPANDED_RADIUS_M
    ) {
      return;
    }

    const last = lastFetchRef.current;
    if (last && last.radius === INITIAL_RADIUS_M && openBars.length === 0) {
      void runFetch(coords.lat, coords.lon, EXPANDED_RADIUS_M);
    }
  }, [
    hasStarted,
    coords,
    openOnly,
    isLoading,
    fetchError,
    searchRadiusMeters,
    openBars.length,
    runFetch,
  ]);

  const displayedBars = useMemo(() => {
    const sourceList = openOnly ? openBars : bars;
    return sourceList.slice(0, 5);
  }, [openOnly, openBars, bars]);

  const clampedIndex =
    displayedBars.length > 0 ? selectedIndex % displayedBars.length : 0;
  const targetBar = displayedBars[clampedIndex] ?? null;

  const emptyMessage = useMemo(() => {
    if (fetchError) return fetchError;
    if (!coords) {
      if (geoStatus === 'locating') return 'Acquiring GPS signal...';
      if (geoError) return geoError;
      return 'Waiting for location...';
    }
    if (openOnly && openBars.length === 0) {
      return `No confirmed open beer bars within ${(searchRadiusMeters / 1000).toFixed(1)} km (${bars.length} venues checked)`;
    }
    return `No beer bars or pubs found within ${(searchRadiusMeters / 1000).toFixed(1)} km`;
  }, [
    fetchError,
    coords,
    geoStatus,
    geoError,
    openOnly,
    openBars.length,
    bars.length,
    searchRadiusMeters,
  ]);

  const handleStartCompass = () => {
    // Must invoke DeviceOrientationEvent.requestPermission directly inside user gesture
    void requestPermission();
    startTracking();
    setHasStarted(true);
  };

  const handleStartDemo = () => {
    setDemoEnabled(true);
    setHasStarted(true);
  };

  const handleManualRefresh = () => {
    if (!coords) {
      startTracking();
      return;
    }
    void runFetch(coords.lat, coords.lon, INITIAL_RADIUS_M);
  };

  const handlePrevBar = () => {
    if (displayedBars.length <= 1) return;
    setSelectedIndex(
      (prev) => (prev - 1 + displayedBars.length) % displayedBars.length
    );
  };

  const handleNextBar = () => {
    if (displayedBars.length <= 1) return;
    setSelectedIndex((prev) => (prev + 1) % displayedBars.length);
  };

  const mapsHref = targetBar
    ? getMapsUrl(targetBar.lat, targetBar.lon, targetBar.name)
    : undefined;

  return (
    <div className="relative flex h-[100dvh] w-full flex-col justify-between overflow-hidden bg-[#0d0e11] text-[#f4f4f2]">
      {!hasStarted && (
        <OnboardingGate
          onStartCompass={handleStartCompass}
          onStartDemo={handleStartDemo}
          compassDenied={compassPermission === 'denied'}
        />
      )}

      {/* Main single-screen Nordic container */}
      <div className="relative z-10 mx-auto flex h-full w-full max-w-md flex-col justify-between gap-2.5 overflow-hidden px-4 safe-pt safe-pb">
        {/* Header */}
        <header className="relative z-20 flex shrink-0 items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-xs font-semibold tracking-[0.18em] uppercase text-[#f4f4f2] leading-none">
              Bar Compass
            </h1>
            <div className="mt-1 flex items-center gap-1.5 text-[11px] text-zinc-500">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  demoEnabled
                    ? 'bg-[#e5a93c]'
                    : geoStatus === 'active'
                      ? 'bg-emerald-400'
                      : geoStatus === 'denied' || geoStatus === 'error'
                        ? 'bg-rose-400'
                        : 'bg-zinc-600'
                }`}
              />
              <span className="truncate">
                {demoEnabled
                  ? `Demo · ${Math.round(demoHeading)}°`
                  : geoStatus === 'active'
                    ? `GPS ±${Math.round(coords?.accuracy ?? 0)}m · ${(searchRadiusMeters / 1000).toFixed(1)}km`
                    : geoStatus === 'locating'
                      ? 'Locating GPS'
                      : 'GPS inactive'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setDebugOpen(true)}
              aria-label="Open demo and debug drawer"
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-medium transition cursor-pointer ${
                demoEnabled
                  ? 'border-[#e5a93c]/40 bg-[#e5a93c]/10 text-[#f0c46c]'
                  : 'border-white/[0.08] bg-[#13151a] text-zinc-300 hover:border-white/20'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5 stroke-[1.75]" />
              <span>Demo</span>
            </button>

            <button
              type="button"
              onClick={handleManualRefresh}
              disabled={isLoading}
              aria-label="Refresh nearby bars"
              className="flex h-8.5 w-8.5 items-center justify-center rounded-xl border border-white/[0.08] bg-[#13151a] text-zinc-300 transition active:scale-95 hover:border-white/20 hover:text-white disabled:opacity-45 cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 stroke-[1.75] ${
                  isLoading ? 'animate-spin text-[#e5a93c]' : ''
                }`}
              />
            </button>
          </div>
        </header>

        {/* Top Bar Info Card */}
        <section className="relative z-20 shrink-0">
          <BarInfoCard
            bar={targetBar}
            currentIndex={clampedIndex}
            totalDisplayed={displayedBars.length}
            onPrev={handlePrevBar}
            onNext={handleNextBar}
            isLoading={isLoading}
            emptyMessage={emptyMessage}
            searchRadiusMeters={searchRadiusMeters}
          />
        </section>

        {/* Center Minimalist Compass */}
        <main className="relative z-10 flex flex-1 items-center justify-center min-h-0 overflow-hidden">
          <CompassDial
            bearingDegrees={targetBar?.bearingDegrees ?? null}
            headingDegrees={heading}
            hasTarget={targetBar !== null}
            isLoading={isLoading}
            hasSensorHeading={heading !== null}
          />
        </main>

        {/* Bottom Thumb-Friendly Controls */}
        <footer className="relative z-20 flex shrink-0 flex-col gap-2">
          {geoError && !demoEnabled && (
            <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 py-1.5 text-center text-[11px] text-rose-200">
              {geoError}
            </div>
          )}

          <div className="grid grid-cols-5 gap-2.5">
            {/* Tactile Scandinavian Open Only Toggle */}
            <button
              type="button"
              role="switch"
              aria-checked={openOnly}
              onClick={() => {
                setOpenOnly((prev) => !prev);
                setSelectedIndex(0);
              }}
              className={`col-span-3 min-w-0 flex items-center justify-between rounded-xl border px-3.5 py-3 transition active:scale-[0.98] cursor-pointer ${
                openOnly
                  ? 'border-[#e5a93c]/40 bg-[#17191f] text-[#f4f4f2]'
                  : 'border-white/[0.08] bg-[#13151a] text-zinc-400'
              }`}
            >
              <div className="text-left min-w-0">
                <div className="text-xs font-semibold tracking-wide text-[#f4f4f2]">
                  Open Only
                </div>
                <div className="text-[11px] text-zinc-500 truncate">
                  {openOnly
                    ? `${openBars.length} open nearby`
                    : `${bars.length} total nearby`}
                </div>
              </div>

              <span
                className={`relative ml-2 h-5 w-9 shrink-0 rounded-full transition-colors ${
                  openOnly ? 'bg-[#e5a93c]' : 'bg-zinc-700'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-[#0d0e11] transition-transform ${
                    openOnly ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </span>
            </button>

            {/* Clean Alabaster Maps CTA */}
            <a
              href={mapsHref ?? '#'}
              target="_blank"
              rel="noopener noreferrer"
              aria-disabled={!mapsHref}
              onClick={(e) => {
                if (!mapsHref) e.preventDefault();
              }}
              className={`col-span-2 min-w-0 flex items-center justify-center gap-1 rounded-xl px-3 py-3 text-xs font-semibold tracking-wide transition active:scale-[0.98] ${
                mapsHref
                  ? 'bg-[#f4f4f2] text-[#0d0e11] hover:bg-white'
                  : 'border border-white/[0.06] bg-[#13151a] text-zinc-600 pointer-events-none'
              }`}
            >
              <span>Maps</span>
              <ArrowUpRight className="h-3.5 w-3.5 stroke-[2]" />
            </a>
          </div>
        </footer>
      </div>

      {/* Desktop Testing & Diagnostics Drawer */}
      <DebugDrawer
        open={debugOpen}
        onClose={() => setDebugOpen(false)}
        demoEnabled={demoEnabled}
        onToggleDemo={setDemoEnabled}
        demoCoords={demoCoords}
        onChangeDemoCoords={(next) => {
          lastFetchRef.current = null;
          setDemoCoords(next);
        }}
        demoHeading={demoHeading}
        onChangeDemoHeading={setDemoHeading}
        liveCoords={coords}
        activeHeading={heading}
        compassSource={compassSource}
        targetBar={targetBar}
        searchRadiusMeters={searchRadiusMeters}
        totalFetched={bars.length}
        openCount={openBars.length}
      />
    </div>
  );
}
