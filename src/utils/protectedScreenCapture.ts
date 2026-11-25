import * as ScreenCapture from 'expo-screen-capture';
import { Platform } from 'react-native';

import { VaultError } from '../db/vaultSecrets';

let nextKey = 0;
let owners = 0;
let tail = Promise.resolve();
const unavailable = () => new VaultError('capture_unavailable', 'This device could not protect the screen. The QR remains locked.');

function queue<T>(work: () => Promise<T>) {
  const result = tail.then(work);
  tail = result.then(() => undefined, () => undefined);
  return result;
}

export function acquireProtectedScreen() {
  return queue(async () => {
    if ((Platform.OS !== 'android' && Platform.OS !== 'ios') || !(await ScreenCapture.isAvailableAsync())) throw unavailable();
    const key = `kyvlo-protected-${++nextKey}`;
    try {
      await ScreenCapture.preventScreenCaptureAsync(key);
      if (Platform.OS === 'ios' && owners === 0) await ScreenCapture.enableAppSwitcherProtectionAsync(1);
    } catch {
      await ScreenCapture.allowScreenCaptureAsync(key).catch(() => {});
      if (Platform.OS === 'ios' && owners === 0) await ScreenCapture.disableAppSwitcherProtectionAsync().catch(() => {});
      throw unavailable();
    }
    owners++;
    let released = false;
    return () => {
      if (released) return;
      released = true;
      // Keep the native guard active until React has had a chance to remove the QR surface.
      requestAnimationFrame(() => requestAnimationFrame(() => {
        void queue(async () => {
          owners--;
          await ScreenCapture.allowScreenCaptureAsync(key).catch(() => {});
          if (Platform.OS === 'ios' && owners === 0) await ScreenCapture.disableAppSwitcherProtectionAsync().catch(() => {});
        });
      }));
    };
  });
}
