import { useCallback, useEffect, useRef, useState } from 'react';
import type { Coordinates } from '../types';

export type GeoStatus = 'idle' | 'locating' | 'active' | 'denied' | 'error' | 'demo';

interface UseGeolocationOptions {
  demoCoords: Coordinates | null;
}

export function useGeolocation({ demoCoords }: UseGeolocationOptions) {
  const [liveCoords, setLiveCoords] = useState<Coordinates | null>(null);
  const [liveStatus, setLiveStatus] = useState<GeoStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const watchIdRef = useRef<number | null>(null);

  const stopTracking = useCallback(() => {
    if (watchIdRef.current !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, []);

  const startTracking = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setLiveStatus('error');
      setError('Geolocation is not supported by this browser.');
      return;
    }

    stopTracking();
    setLiveStatus('locating');
    setError(null);

    watchIdRef.current = navigator.geolocation.watchPosition(
      (position) => {
        setLiveCoords({
          lat: position.coords.latitude,
          lon: position.coords.longitude,
          accuracy: position.coords.accuracy,
        });
        setLiveStatus('active');
        setError(null);
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setLiveStatus('denied');
          setError('Location permission denied. Enable GPS or use Demo Mode.');
        } else if (err.code === err.POSITION_UNAVAILABLE) {
          setLiveStatus('error');
          setError('Location unavailable. Try moving outdoors or use Demo Mode.');
        } else {
          setLiveStatus('error');
          setError('Timed out waiting for GPS signal.');
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 4000,
        timeout: 15000,
      }
    );
  }, [stopTracking]);

  useEffect(() => {
    return () => {
      stopTracking();
    };
  }, [stopTracking]);

  if (demoCoords) {
    return {
      coords: demoCoords,
      status: 'demo' as GeoStatus,
      error: null,
      startTracking,
    };
  }

  return {
    coords: liveCoords,
    status: liveStatus,
    error,
    startTracking,
  };
}
