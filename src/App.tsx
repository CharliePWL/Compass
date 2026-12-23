import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Moon,
  RefreshCw,
  Share2,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import { BarInfoCard } from './components/BarInfoCard';
import { CompassDial } from './components/CompassDial';
import { OnboardingGate } from './components/OnboardingGate';
import { VenueListSheet } from './components/VenueListSheet';
import { useCompass } from './hooks/useCompass';
import { useGeolocation } from './hooks/useGeolocation';
import { useWakeLock } from './hooks/useWakeLock';
import {
  fetchNearbyBars,
  getCachedNearbyBars,
  mergeVenueLists,
  recomputeBarMetrics,
  type FetchScope,
} from './services/overpass';
import type { BarPlace, Coordinates, ThemeMode, VenueCategory } from './types';
import {
  getMapsUrl,
  haversineDistanceMeters,
  normalizeDegrees,
  shortestAngleDelta,
} from './utils/geo';
import { triggerHaptic } from './utils/haptics';

const INITIAL_RADIUS_M = 1500;
const EXPANDED_RADIUS_M = 5000;
const REFETCH_DISTANCE_THRESHOLD_M = 200;
const REFETCH_INTERVAL_MS = 120_000;
const RECHECK_INTERVAL_MS = 5_000;
const MANUAL_LOCK_DURATION_MS = 60_000;
const THEME_STORAGE_KEY = 'bar-compass:theme';

const IS_TEST_HARNESS =
  import.meta.env.DEV &&
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('test') === '1';

const INITIAL_DEMO_ACTIVE =
  IS_TEST_HARNESS &&
  new URLSearchParams(window.location.search).get('demo') === '1';

const DEFAULT_DEMO_COORDS: Coordinates = {
  lat: 51.5136,
  lon: -0.1365,
  accuracy: 5,
};

const LazyDebugDrawer = import.meta.env.DEV
  ? lazy(() =>
      import('./components/DebugDrawer').then((m) => ({
        default: m.DebugDrawer,
      }))
    )
  : null;

const CATEGORY_TABS: { id: VenueCategory; label: string }[] = [
  { id: 'bars', label: 'Bars / Pubs' },
  { id: 'dance', label: 'Dance' },
  { id: 'alcohol', label: 'Any Alcohol' },
];

const CATEGORY_EMPTY_LABEL: Record<VenueCategory, string> = {
  bars: 'beer bars or pubs',
  dance: 'dance bars or clubs',
  alcohol: 'alcohol venues',
};

const CATEGORY_LIST_TITLE: Record<VenueCategory, string> = {
  bars: 'Beer Bars & Pubs',
  dance: 'Dance Bars & Clubs',
  alcohol: 'Alcohol Venues',
};

function readInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'light';
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'night') return saved;
  } catch {
    // Ignore storage read errors
  }
  return 'light';
}

function formatCheckTime(ts: number | null): string {
  if (!ts) return '—';
  const d = new Date(ts);
  return [d.getHours(), d.getMinutes(), d.getSeconds()]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
}

export default function App() {
  const [hasStarted, setHasStarted] = useState(INITIAL_DEMO_ACTIVE);
  const [theme, setTheme] = useState<ThemeMode>(readInitialTheme);
  const [category, setCategory] = useState<VenueCategory>('bars');
  const [openOnly, setOpenOnly] = useState(true);
  const [listOpen, setListOpen] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);

  // Manual lock state (tracks venue ID so re-sorting doesn't jump to another venue)
  const [lockedVenueId, setLockedVenueId] = useState<string | null>(null);
  const [manualLockUntil, setManualLockUntil] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Dev-only test harness state (tree-shaken in production builds)
  const [debugOpen, setDebugOpen] = useState(false);
  const [demoEnabled, setDemoEnabled] = useState(INITIAL_DEMO_ACTIVE);
  const [demoCoords, setDemoCoords] = useState<Coordinates>(DEFAULT_DEMO_COORDS);
  const [demoHeading, setDemoHeading] = useState(0);

  // Venues & Overpass fetch state
  const [bars, setBars] = useState<BarPlace[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isFromCache, setIsFromCache] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);
  const [lastFetchedAt, setLastFetchedAt] = useState<number | null>(null);
  const [lastFetchCoords, setLastFetchCoords] = useState<{
    lat: number;
    lon: number;
  } | null>(null);
  const [expandedRadiusByCat, setExpandedRadiusByCat] = useState<
    Partial<Record<VenueCategory, number>>
  >({});

  const lastFetchRef = useRef<{
    lat: number;
    lon: number;
    radius: number;
    fetchedAt: number;
  } | null>(null);
  const expandedAttemptedRef = useRef<Set<VenueCategory>>(new Set());
  const abortRef = useRef<AbortController | null>(null);
  const coordsRef = useRef<Coordinates | null>(null);
  const isLoadingRef = useRef(false);
  const manualLockUntilRef = useRef<number | null>(null);
  const wasAlignedRef = useRef(false);
  const lastAlignHapticRef = useRef(0);
  const arrivedVenueIdRef = useRef<string | null>(null);

  const isNight = theme === 'night';

  useWakeLock(hasStarted);

  useEffect(() => {
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'night' ? '#111317' : '#F3F3F1');
    }
  }, [theme]);

  const isDemoActive = IS_TEST_HARNESS && demoEnabled;

  const { coords, status: geoStatus, error: geoError, startTracking } =
    useGeolocation({
      demoCoords: isDemoActive ? demoCoords : null,
    });

  const {
    heading,
    needsCalibration,
    source: compassSource,
    permission: compassPermission,
    requestPermission,
  } = useCompass({
    demoHeading: isDemoActive ? demoHeading : null,
  });

  useEffect(() => {
    coordsRef.current = coords;
  }, [coords]);

  useEffect(() => {
    isLoadingRef.current = isLoading;
  }, [isLoading]);

  useEffect(() => {
    manualLockUntilRef.current = manualLockUntil;
  }, [manualLockUntil]);

  const runFetch = useCallback(
    async (lat: number, lon: number, radius: number, scope: FetchScope = 'all') => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const startedAt = Date.now();
      if (scope === 'all') {
        lastFetchRef.current = { lat, lon, radius, fetchedAt: startedAt };

        // Instant stale-while-revalidate hydration from recent spatial cache
        const cached = getCachedNearbyBars(lat, lon, radius, 'all');
        if (cached && cached.bars.length > 0) {
          setBars(cached.bars);
          setIsFromCache(true);
          setLastCheckedAt(startedAt);
        } else {
          // Clear stale venues from any distant previous city while fetching
          setBars((prev) => {
            if (prev.length === 0) return prev;
            const firstDist = haversineDistanceMeters(lat, lon, prev[0].lat, prev[0].lon);
            return firstDist > 6000 ? [] : prev;
          });
          setIsFromCache(false);
        }
      }

      isLoadingRef.current = true;
      setIsLoading(true);
      setFetchError(null);

      try {
        const result = await fetchNearbyBars(
          lat,
          lon,
          radius,
          controller.signal,
          scope
        );
        if (controller.signal.aborted) return;

        const now = Date.now();
        const latestCoords = coordsRef.current ?? { lat, lon };
        setIsFromCache(Boolean(result.fromCache));

        if (scope === 'all') {
          lastFetchRef.current = { lat, lon, radius, fetchedAt: now };
          expandedAttemptedRef.current.clear();
          setExpandedRadiusByCat({});
          setLastFetchCoords({ lat, lon });
          const movedDuringFetch = haversineDistanceMeters(
            lat,
            lon,
            latestCoords.lat,
            latestCoords.lon
          );
          setBars(
            movedDuringFetch > 1
              ? recomputeBarMetrics(
                  result.bars,
                  latestCoords.lat,
                  latestCoords.lon,
                  new Date(now)
                )
              : result.bars
          );
        } else {
          expandedAttemptedRef.current.add(scope);
          setExpandedRadiusByCat((prev) => ({ ...prev, [scope]: radius }));
          setBars((prev) =>
            mergeVenueLists(
              prev,
              result.bars,
              latestCoords.lat,
              latestCoords.lon,
              new Date(now)
            )
          );
        }

        setLastFetchedAt(now);
        setLastCheckedAt(now);
      } catch (err) {
        if (controller.signal.aborted) return;
        const msg =
          err instanceof Error ? err.message : 'Unable to fetch nearby venues.';
        setFetchError(msg);
      } finally {
        if (!controller.signal.aborted) {
          isLoadingRef.current = false;
          setIsLoading(false);
        }
      }
    },
    []
  );

  // Immediately recalculate cached distances on GPS update, and re-query Overpass if moved > 200m
  useEffect(() => {
    if (!hasStarted || !coords) return;

    const last = lastFetchRef.current;
    if (!last) {
      void runFetch(coords.lat, coords.lon, INITIAL_RADIUS_M, 'all');
      return;
    }

    const now = Date.now();
    setBars((prev) =>
      prev.length > 0
        ? recomputeBarMetrics(prev, coords.lat, coords.lon, new Date(now))
        : prev
    );
    setLastCheckedAt(now);
    setNowMs(now);

    const movedMeters = haversineDistanceMeters(
      last.lat,
      last.lon,
      coords.lat,
      coords.lon
    );

    if (movedMeters > REFETCH_DISTANCE_THRESHOLD_M) {
      void runFetch(coords.lat, coords.lon, INITIAL_RADIUS_M, 'all');
    }
  }, [hasStarted, coords, runFetch]);

  // Background checker: every 5s recalculate distances & hours, release expired lock, and refresh Overpass if > 200m or >= 2 min
  useEffect(() => {
    if (!hasStarted) return;

    const id = window.setInterval(() => {
      const currentCoords = coordsRef.current;
      if (!currentCoords) return;

      const now = Date.now();
      setNowMs(now);
      setBars((prev) =>
        prev.length > 0
          ? recomputeBarMetrics(
              prev,
              currentCoords.lat,
              currentCoords.lon,
              new Date(now)
            )
          : prev
      );
      setLastCheckedAt(now);

      if (manualLockUntilRef.current !== null && now >= manualLockUntilRef.current) {
        setLockedVenueId(null);
        setManualLockUntil(null);
      }

      if (isLoadingRef.current) return;

      const last = lastFetchRef.current;
      if (!last) {
        void runFetch(currentCoords.lat, currentCoords.lon, INITIAL_RADIUS_M, 'all');
        return;
      }

      const movedMeters = haversineDistanceMeters(
        last.lat,
        last.lon,
        currentCoords.lat,
        currentCoords.lon
      );
      const elapsedMs = now - last.fetchedAt;

      if (
        movedMeters > REFETCH_DISTANCE_THRESHOLD_M ||
        elapsedMs >= REFETCH_INTERVAL_MS
      ) {
        void runFetch(currentCoords.lat, currentCoords.lon, INITIAL_RADIUS_M, 'all');
      }
    }, RECHECK_INTERVAL_MS);

    return () => window.clearInterval(id);
  }, [hasStarted, runFetch]);

  // 1-second countdown ticker while manual lock is active
  useEffect(() => {
    if (manualLockUntil === null) return;
    const id = window.setInterval(() => {
      const now = Date.now();
      setNowMs(now);
      if (now >= manualLockUntil) {
        setLockedVenueId(null);
        setManualLockUntil(null);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [manualLockUntil]);

  const categoryBars = useMemo(
    () => bars.filter((b) => b.categories.includes(category)),
    [bars, category]
  );

  const openCategoryBars = useMemo(
    () => categoryBars.filter((b) => b.openStatus === 'open'),
    [categoryBars]
  );

  const matchingBars = useMemo(
    () => (openOnly ? openCategoryBars : categoryBars),
    [openOnly, openCategoryBars, categoryBars]
  );

  const searchRadiusMeters = expandedRadiusByCat[category] ?? INITIAL_RADIUS_M;

  // Automatically expand radius from 1.5 km to 5 km if active category yields 0 matching venues
  useEffect(() => {
    if (
      !hasStarted ||
      !coords ||
      isLoading ||
      isLoadingRef.current ||
      fetchError ||
      lastFetchedAt === null ||
      matchingBars.length > 0 ||
      expandedAttemptedRef.current.has(category)
    ) {
      return;
    }

    expandedAttemptedRef.current.add(category);
    void runFetch(coords.lat, coords.lon, EXPANDED_RADIUS_M, category);
  }, [
    hasStarted,
    coords,
    isLoading,
    fetchError,
    lastFetchedAt,
    matchingBars.length,
    category,
    runFetch,
  ]);

  const isManualLocked =
    lockedVenueId !== null && manualLockUntil !== null && nowMs < manualLockUntil;

  const lockRemainingSeconds = isManualLocked
    ? Math.max(1, Math.ceil((manualLockUntil - nowMs) / 1000))
    : 0;

  const lockedIndexInMatching = isManualLocked
    ? matchingBars.findIndex((b) => b.id === lockedVenueId)
    : -1;

  const hasValidManualLock = isManualLocked && lockedIndexInMatching >= 0;

  const displayedBars = useMemo(() => {
    const minCount = hasValidManualLock ? Math.max(5, lockedIndexInMatching + 1) : 5;
    return matchingBars.slice(0, minCount);
  }, [matchingBars, hasValidManualLock, lockedIndexInMatching]);

  const activeIndex = hasValidManualLock ? lockedIndexInMatching : 0;
  const targetBar = displayedBars[activeIndex] ?? null;
  const nearbyBearings = useMemo(
    () =>
      displayedBars
        .filter((b) => b.id !== targetBar?.id)
        .slice(0, 4)
        .map((b) => b.bearingDegrees),
    [displayedBars, targetBar?.id]
  );

  // Subtle tactile haptic when rotating onto target or arriving within 25m
  useEffect(() => {
    if (!hasStarted || !targetBar || heading === null) {
      wasAlignedRef.current = false;
      return;
    }

    const rawArrowAngle = normalizeDegrees(targetBar.bearingDegrees - heading);
    const aligned = Math.abs(shortestAngleDelta(rawArrowAngle, 0)) <= 15;
    const now = Date.now();

    if (aligned && !wasAlignedRef.current && now - lastAlignHapticRef.current > 4000) {
      triggerHaptic(12);
      lastAlignHapticRef.current = now;
    }
    wasAlignedRef.current = aligned;

    if (targetBar.distanceMeters < 25 && arrivedVenueIdRef.current !== targetBar.id) {
      arrivedVenueIdRef.current = targetBar.id;
      triggerHaptic([15, 50, 20]);
    }
  }, [hasStarted, targetBar, heading]);

  const movedSinceFetchMeters = useMemo(() => {
    if (!coords || !lastFetchCoords) return null;
    return haversineDistanceMeters(
      lastFetchCoords.lat,
      lastFetchCoords.lon,
      coords.lat,
      coords.lon
    );
  }, [coords, lastFetchCoords]);

  const emptyMessage = useMemo(() => {
    if (fetchError && bars.length === 0) return fetchError;
    if (!coords) {
      if (geoStatus === 'locating') return 'Acquiring GPS signal...';
      if (geoError) return geoError;
      return 'Waiting for location...';
    }
    const label = CATEGORY_EMPTY_LABEL[category];
    if (openOnly && openCategoryBars.length === 0) {
      return `No confirmed open ${label} within ${(searchRadiusMeters / 1000).toFixed(1)} km (${categoryBars.length} checked)`;
    }
    return `No ${label} found within ${(searchRadiusMeters / 1000).toFixed(1)} km`;
  }, [
    fetchError,
    bars.length,
    coords,
    geoStatus,
    geoError,
    category,
    openOnly,
    openCategoryBars.length,
    categoryBars.length,
    searchRadiusMeters,
  ]);

  const emptySubtext = useMemo(() => {
    if (!coords && geoError && !isDemoActive) {
      return 'Allow location access in browser or phone settings, then tap Refresh.';
    }
    if (!coords && geoStatus === 'locating') {
      return 'Waiting for live coordinates from your device.';
    }
    return null;
  }, [coords, geoError, isDemoActive, geoStatus]);

  const handleStartCompass = () => {
    void requestPermission();
    startTracking();
    setHasStarted(true);
  };

  const handleManualRefresh = () => {
    triggerHaptic(8);
    if (!coords) {
      if (compassPermission === 'idle') {
        void requestPermission();
      }
      startTracking();
      return;
    }
    void runFetch(coords.lat, coords.lon, INITIAL_RADIUS_M, 'all');
  };

  const clearManualLock = () => {
    setLockedVenueId(null);
    setManualLockUntil(null);
  };

  const lockVenue = (venue: BarPlace) => {
    const now = Date.now();
    setLockedVenueId(venue.id);
    setManualLockUntil(now + MANUAL_LOCK_DURATION_MS);
    setNowMs(now);
    triggerHaptic(8);
  };

  const handleCategoryChange = (nextCategory: VenueCategory) => {
    triggerHaptic(8);
    clearManualLock();
    setCategory(nextCategory);
  };

  const handleToggleOpenOnly = () => {
    triggerHaptic(8);
    clearManualLock();
    setOpenOnly((prev) => !prev);
  };

  const handleToggleTheme = () => {
    triggerHaptic(8);
    setTheme((prev) => (prev === 'light' ? 'night' : 'light'));
  };

  const handlePrevBar = () => {
    if (displayedBars.length <= 1) return;
    const prevIdx = (activeIndex - 1 + displayedBars.length) % displayedBars.length;
    const chosen = displayedBars[prevIdx];
    if (chosen) lockVenue(chosen);
  };

  const handleNextBar = () => {
    if (displayedBars.length <= 1) return;
    const nextIdx = (activeIndex + 1) % displayedBars.length;
    const chosen = displayedBars[nextIdx];
    if (chosen) lockVenue(chosen);
  };

  const mapsHref = targetBar
    ? getMapsUrl(targetBar.lat, targetBar.lon, targetBar.name)
    : undefined;

  const handleShareTarget = async () => {
    if (!targetBar || !mapsHref) return;
    triggerHaptic(8);
    const shareText = `${targetBar.name}${targetBar.address ? ` (${targetBar.address})` : ''} — ${Math.round(targetBar.distanceMeters)} m away`;

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: targetBar.name,
          text: shareText,
          url: mapsHref,
        });
        return;
      } catch {
        // User cancelled or share failed; fall back to clipboard below
      }
    }

    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(`${shareText}\n${mapsHref}`);
        setCopiedShare(true);
        window.setTimeout(() => setCopiedShare(false), 1800);
      } catch {
        // Ignore clipboard errors
      }
    }
  };

  return (
    <div
      className={`relative flex h-[100dvh] w-full justify-center overflow-hidden transition-colors ${
        isNight
          ? 'bg-[#090A0D] sm:bg-[#0D0F14] text-[#F3F3F1]'
          : 'bg-[#111317] sm:bg-[#E6E6E3] text-[#111317]'
      }`}
    >
      {!hasStarted && (
        <OnboardingGate
          onStartCompass={handleStartCompass}
          compassDenied={compassPermission === 'denied'}
          theme={theme}
        />
      )}

      <div
        className={`relative z-10 flex h-full w-full max-w-md flex-col justify-between overflow-hidden ${
          isNight ? 'bg-[#090A0D]' : 'bg-[#111317]'
        }`}
      >
        {/* Main sheet with curved bottom edge over dark bottom dock */}
        <div
          className={`flex flex-1 min-h-0 flex-col justify-between gap-2.5 overflow-hidden rounded-b-[28px] px-4 pb-3 safe-pt transition-colors ${
            isNight ? 'bg-[#111317] text-[#F3F3F1]' : 'bg-[#F3F3F1] text-[#111317]'
          }`}
        >
          {/* Clean Header + Pill Category Filter */}
          <header className="relative z-20 flex shrink-0 flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h1
                  className={`text-[22px] font-semibold tracking-tight leading-tight ${
                    isNight ? 'text-[#F3F3F1]' : 'text-[#111317]'
                  }`}
                >
                  Bar Compass
                </h1>
                <div
                  className={`mt-0.5 flex items-center gap-1.5 font-mono text-[11px] tabular-nums ${
                    isNight ? 'text-[#8E929B]' : 'text-[#6E7178]'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                      isDemoActive
                        ? 'bg-[#FF3B30]'
                        : geoStatus === 'active'
                          ? isNight
                            ? 'bg-emerald-400'
                            : 'bg-[#111317]'
                          : geoStatus === 'denied' || geoStatus === 'error'
                            ? 'bg-[#FF3B30]'
                            : 'bg-[#B8BAC0]'
                    }`}
                  />
                  <span className="truncate">
                    {isDemoActive
                      ? `Demo · ${Math.round(demoHeading)}°`
                      : geoStatus === 'active'
                        ? `GPS ±${Math.round(coords?.accuracy ?? 0)}m · ${(searchRadiusMeters / 1000).toFixed(1)} km`
                        : geoStatus === 'locating'
                          ? 'Locating GPS'
                          : 'GPS inactive'}
                    {isFromCache ? ' · Cached' : ''}
                    {lastCheckedAt ? ` · ${formatCheckTime(lastCheckedAt)}` : ''}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleToggleTheme}
                  aria-label={isNight ? 'Switch to light mode' : 'Switch to night mode'}
                  title={isNight ? 'Daylight mode' : 'Night mode'}
                  className={`flex h-9 w-9 items-center justify-center rounded-full border transition-colors cursor-pointer ${
                    isNight
                      ? 'border-white/10 bg-[#1A1D24] text-[#F3F3F1] hover:bg-[#232730]'
                      : 'border-black/[0.06] bg-white text-[#111317] hover:bg-[#EAEAE6]'
                  }`}
                >
                  {isNight ? (
                    <Sun className="h-3.5 w-3.5 stroke-[2]" />
                  ) : (
                    <Moon className="h-3.5 w-3.5 stroke-[2]" />
                  )}
                </button>

                {IS_TEST_HARNESS && (
                  <button
                    type="button"
                    onClick={() => setDebugOpen(true)}
                    aria-label="Open test and diagnostics drawer"
                    className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors cursor-pointer ${
                      isDemoActive
                        ? isNight
                          ? 'border-[#FF3B30] bg-[#FF3B30] text-white'
                          : 'border-[#111317] bg-[#111317] text-white'
                        : isNight
                          ? 'border-white/10 bg-[#1A1D24] text-[#F3F3F1] hover:bg-[#232730]'
                          : 'border-black/[0.06] bg-white text-[#111317] hover:bg-[#EAEAE6]'
                    }`}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5 stroke-[2]" />
                    <span>Test</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleManualRefresh}
                  disabled={isLoading}
                  aria-label="Refresh nearby venues"
                  className={`flex h-9 w-9 items-center justify-center rounded-full border transition-colors disabled:opacity-40 cursor-pointer ${
                    isNight
                      ? 'border-white/10 bg-[#1A1D24] text-[#F3F3F1] hover:bg-[#232730]'
                      : 'border-black/[0.06] bg-white text-[#111317] hover:bg-[#EAEAE6]'
                  }`}
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 stroke-[2] ${isLoading ? 'animate-spin' : ''}`}
                  />
                </button>
              </div>
            </div>

            {/* 3-Way Pill Filter */}
            <div
              role="tablist"
              aria-label="Venue category filter"
              className="grid grid-cols-3 gap-2"
            >
              {CATEGORY_TABS.map((tab) => {
                const isActive = category === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => handleCategoryChange(tab.id)}
                    className={`rounded-full py-2 px-2 text-center text-xs transition-colors cursor-pointer ${
                      isActive
                        ? isNight
                          ? 'bg-[#F3F3F1] font-semibold text-[#111317]'
                          : 'bg-[#111317] font-semibold text-white'
                        : isNight
                          ? 'border border-white/[0.08] bg-[#171A21] font-medium text-[#9CA0A8] hover:text-[#F3F3F1]'
                          : 'border border-black/[0.06] bg-white font-medium text-[#555860] hover:text-[#111317]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </header>

          {/* Center Geometric Compass */}
          <main className="relative z-10 flex flex-1 items-center justify-center min-h-0 overflow-hidden">
            <CompassDial
              bearingDegrees={targetBar?.bearingDegrees ?? null}
              headingDegrees={heading}
              distanceMeters={targetBar?.distanceMeters ?? null}
              nearbyBearings={nearbyBearings}
              hasTarget={targetBar !== null}
              isLoading={isLoading}
              hasSensorHeading={heading !== null}
              needsCalibration={needsCalibration}
              theme={theme}
            />
          </main>

          {/* Venue Readout Card */}
          <section className="relative z-20 flex shrink-0 flex-col gap-2">
            <BarInfoCard
              bar={targetBar}
              currentIndex={activeIndex}
              totalDisplayed={displayedBars.length}
              totalAvailable={matchingBars.length}
              onPrev={handlePrevBar}
              onNext={handleNextBar}
              onOpenList={() => setListOpen(true)}
              isManualLocked={hasValidManualLock}
              lockRemainingSeconds={lockRemainingSeconds}
              onResetAuto={clearManualLock}
              isLoading={isLoading}
              emptyMessage={emptyMessage}
              emptySubtext={emptySubtext}
              searchRadiusMeters={searchRadiusMeters}
              theme={theme}
              nowMs={nowMs}
            />

            {geoError && !isDemoActive && targetBar !== null && (
              <div
                className={`rounded-2xl border border-[#FF3B30] px-3.5 py-2 text-center text-xs ${
                  isNight ? 'bg-[#171A21] text-[#F3F3F1]' : 'bg-white text-[#111317]'
                }`}
              >
                {geoError}
              </div>
            )}
          </section>
        </div>

        {/* Curved Dark Bottom Dock */}
        <footer
          className={`relative z-20 flex shrink-0 items-center justify-between gap-2 px-4 pt-3 safe-pb ${
            isNight ? 'bg-[#090A0D]' : 'bg-[#111317]'
          }`}
        >
          {/* Tactile Open Only Toggle */}
          <button
            type="button"
            role="switch"
            aria-checked={openOnly}
            onClick={handleToggleOpenOnly}
            className="min-w-0 flex-1 flex items-center justify-between rounded-full bg-[#1D2026] px-4 py-2.5 transition-colors hover:bg-[#272B33] cursor-pointer"
          >
            <div className="text-left min-w-0">
              <div className="text-xs font-semibold text-white">Open Only</div>
              <div className="font-mono text-[11px] text-[#8E929B] truncate tabular-nums">
                {openOnly
                  ? `${openCategoryBars.length} open nearby`
                  : `${categoryBars.length} total nearby`}
              </div>
            </div>

            <span
              className={`relative ml-2.5 h-6 w-11 shrink-0 rounded-full transition-colors ${
                openOnly ? 'bg-[#FF3B30]' : 'bg-[#363A44]'
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white transition-transform ${
                  openOnly ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </span>
          </button>

          {/* Share / Copy Spot */}
          <button
            type="button"
            onClick={() => void handleShareTarget()}
            disabled={!mapsHref}
            aria-label={copiedShare ? 'Venue link copied' : 'Share venue location'}
            title={copiedShare ? 'Copied!' : 'Share spot'}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors cursor-pointer ${
              mapsHref
                ? copiedShare
                  ? 'bg-emerald-500 text-white'
                  : 'bg-[#1D2026] text-white hover:bg-[#272B33]'
                : 'bg-[#1D2026] text-[#555963] pointer-events-none'
            }`}
          >
            {copiedShare ? (
              <Check className="h-4 w-4 stroke-[2.25]" />
            ) : (
              <Share2 className="h-4 w-4 stroke-[2]" />
            )}
          </button>

          {/* High-Contrast White Pill Maps CTA */}
          <a
            href={mapsHref ?? '#'}
            target="_blank"
            rel="noopener noreferrer"
            aria-disabled={!mapsHref}
            onClick={(e) => {
              if (!mapsHref) e.preventDefault();
            }}
            className={`shrink-0 inline-flex items-center justify-center gap-1.5 rounded-full px-5 py-3 text-sm font-semibold transition-colors ${
              mapsHref
                ? 'bg-white text-[#111317] hover:bg-[#EAEAE6]'
                : 'bg-[#1D2026] text-[#555963] pointer-events-none'
            }`}
          >
            <span>Maps</span>
            <ArrowUpRight className="h-4 w-4 stroke-[2]" />
          </a>
        </footer>
      </div>

      {/* Nearby Top 10 Quick-Pick List */}
      <VenueListSheet
        open={listOpen}
        onClose={() => setListOpen(false)}
        venues={matchingBars.slice(0, 10)}
        activeId={targetBar?.id ?? null}
        headingDegrees={heading}
        onSelectVenue={lockVenue}
        theme={theme}
        categoryLabel={CATEGORY_LIST_TITLE[category]}
        nowMs={nowMs}
      />

      {/* Dev-only Testing & Diagnostics Drawer */}
      {IS_TEST_HARNESS && LazyDebugDrawer && (
        <Suspense fallback={null}>
          <LazyDebugDrawer
            open={debugOpen}
            onClose={() => setDebugOpen(false)}
            demoEnabled={demoEnabled}
            onToggleDemo={setDemoEnabled}
            demoCoords={demoCoords}
            onChangeDemoCoords={(next) => {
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
            categoryCount={categoryBars.length}
            openCount={openCategoryBars.length}
            lastCheckedAt={lastCheckedAt}
            lastFetchedAt={lastFetchedAt}
            movedSinceFetchMeters={movedSinceFetchMeters}
            isManualLocked={hasValidManualLock}
            lockRemainingSeconds={lockRemainingSeconds}
            theme={theme}
            onToggleTheme={handleToggleTheme}
          />
        </Suspense>
      )}
    </div>
  );
}
