import {useEffect, useState} from 'react';
import {networkMonitor, type NetworkStatusSnapshot} from '../services/networkMonitor';

/**
 * Reliable connectivity hook combining `navigator.onLine` / `online` / `offline`
 * events with real recent fetch failure state (detects captive or dead Wi-Fi).
 */
export function useNetworkStatus(): NetworkStatusSnapshot {
  const [snapshot, setSnapshot] = useState<NetworkStatusSnapshot>(() =>
    networkMonitor.getSnapshot()
  );

  useEffect(() => {
    return networkMonitor.subscribe(setSnapshot);
  }, []);

  return snapshot;
}
