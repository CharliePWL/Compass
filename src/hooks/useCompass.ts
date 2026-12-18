import { useCallback, useEffect, useRef, useState } from 'react';
import { normalizeDegrees, shortestAngleDelta } from '../utils/geo';

export type CompassSource = 'ios' | 'absolute' | 'relative' | 'demo' | 'none';
export type CompassPermission = 'idle' | 'granted' | 'denied';

interface IOSDeviceOrientationEvent extends DeviceOrientationEvent {
  webkitCompassHeading?: number;
  webkitCompassAccuracy?: number;
}

interface DeviceOrientationEventConstructorWithPermission {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

interface UseCompassOptions {
  demoHeading: number | null;
}

export function useCompass({ demoHeading }: UseCompassOptions) {
  const [liveHeading, setLiveHeading] = useState<number | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [source, setSource] = useState<CompassSource>('none');
  const [permission, setPermission] = useState<CompassPermission>('idle');
  const [listening, setListening] = useState(false);

  const smoothedHeadingRef = useRef<number | null>(null);
  const hasAbsoluteRef = useRef(false);

  const requestPermission = useCallback(async (): Promise<CompassPermission> => {
    const ctor = (
      typeof DeviceOrientationEvent !== 'undefined'
        ? DeviceOrientationEvent
        : null
    ) as DeviceOrientationEventConstructorWithPermission | null;

    if (ctor && typeof ctor.requestPermission === 'function') {
      try {
        const result = await ctor.requestPermission();
        const mapped: CompassPermission = result === 'granted' ? 'granted' : 'denied';
        setPermission(mapped);
        if (mapped === 'granted') {
          setListening(true);
        }
        return mapped;
      } catch {
        setPermission('denied');
        return 'denied';
      }
    }

    setPermission('granted');
    setListening(true);
    return 'granted';
  }, []);

  useEffect(() => {
    if (!listening || demoHeading !== null) return;

    const updateHeading = (
      raw: number,
      nextSource: CompassSource,
      nextAccuracy?: number
    ) => {
      const normalized = normalizeDegrees(raw);
      if (smoothedHeadingRef.current === null) {
        smoothedHeadingRef.current = normalized;
      } else {
        const delta = shortestAngleDelta(smoothedHeadingRef.current, normalized);
        smoothedHeadingRef.current = normalizeDegrees(
          smoothedHeadingRef.current + delta * 0.35
        );
      }
      setLiveHeading(smoothedHeadingRef.current);
      setSource(nextSource);
      if (typeof nextAccuracy === 'number' && !Number.isNaN(nextAccuracy)) {
        setAccuracy(nextAccuracy);
      }
    };

    const getScreenAngle = (): number => {
      if (typeof window !== 'undefined' && window.screen?.orientation?.angle != null) {
        return window.screen.orientation.angle;
      }
      return 0;
    };

    const handleAbsoluteOrientation = (event: Event) => {
      const ev = event as IOSDeviceOrientationEvent;
      if (
        typeof ev.webkitCompassHeading === 'number' &&
        !Number.isNaN(ev.webkitCompassHeading)
      ) {
        hasAbsoluteRef.current = true;
        updateHeading(ev.webkitCompassHeading, 'ios', ev.webkitCompassAccuracy);
        return;
      }
      if (typeof ev.alpha === 'number' && !Number.isNaN(ev.alpha)) {
        hasAbsoluteRef.current = true;
        const heading = normalizeDegrees(360 - ev.alpha + getScreenAngle());
        updateHeading(heading, 'absolute');
      }
    };

    const handleOrientation = (event: Event) => {
      const ev = event as IOSDeviceOrientationEvent;

      if (
        typeof ev.webkitCompassHeading === 'number' &&
        !Number.isNaN(ev.webkitCompassHeading)
      ) {
        updateHeading(ev.webkitCompassHeading, 'ios', ev.webkitCompassAccuracy);
        return;
      }

      if (hasAbsoluteRef.current && !ev.absolute) {
        return;
      }

      if (typeof ev.alpha === 'number' && !Number.isNaN(ev.alpha)) {
        const heading = normalizeDegrees(360 - ev.alpha + getScreenAngle());
        updateHeading(heading, ev.absolute ? 'absolute' : 'relative');
      }
    };

    window.addEventListener('deviceorientationabsolute', handleAbsoluteOrientation, true);
    window.addEventListener('deviceorientation', handleOrientation, true);

    return () => {
      window.removeEventListener('deviceorientationabsolute', handleAbsoluteOrientation, true);
      window.removeEventListener('deviceorientation', handleOrientation, true);
    };
  }, [listening, demoHeading]);

  if (demoHeading !== null) {
    return {
      heading: normalizeDegrees(demoHeading),
      accuracy: 5,
      needsCalibration: false,
      source: 'demo' as CompassSource,
      permission,
      requestPermission,
    };
  }

  const needsCalibration =
    source === 'ios' && accuracy !== null && (accuracy < 0 || accuracy > 25);

  return {
    heading: liveHeading,
    accuracy,
    needsCalibration,
    source,
    permission,
    requestPermission,
  };
}
