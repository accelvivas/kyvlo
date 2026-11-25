import * as Brightness from 'expo-brightness';
import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';

import { createQRBrightnessLease } from '@/utils/qrBrightnessLease';

// iOS only exposes a display-wide override. Limit writes to Android's activity window.
const enabled = Platform.OS === 'android';
const lease = createQRBrightnessLease({
  foreground: () => AppState.currentState === 'active',
  async read() {
    if (!(await Brightness.isAvailableAsync())) return null;
    if (await Brightness.isUsingSystemBrightnessAsync()) return { kind: 'inherited' };
    return { kind: 'activity', value: await Brightness.getBrightnessAsync() };
  },
  boost: () => Brightness.setBrightnessAsync(1),
  restore: (previous) => previous.kind === 'inherited' ? Brightness.restoreSystemBrightnessAsync() :
    Brightness.setBrightnessAsync(previous.value),
});

// A dismissed viewer can be gone by the time Android supplies an activity again.
if (enabled) AppState.addEventListener('change', () => { void lease.sync(); });

export function useQRBrightness() {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!enabled || AppState.currentState !== 'active') return;
    const release = lease.acquire(() => setFailed(true));
    const state = AppState.addEventListener('change', (next) => { if (next !== 'active') release(); });
    const blur = AppState.addEventListener('blur', release);
    return () => {
      state.remove();
      blur.remove();
      release();
    };
  }, []);
  return failed;
}
