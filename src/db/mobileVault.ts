import * as LocalAuthentication from 'expo-local-authentication';
import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import type { SQLiteDatabase } from 'expo-sqlite';
import { AppState, Platform } from 'react-native';

import { confirmVaultAuthentication } from '../utils/vaultAuthentication';
import { vaultImageFiles } from '../utils/vaultImageFiles';
import { createVaultRepository } from './vaultRepo';
import { expiredView, type VaultSecurity } from './vaultSecrets';

const storageOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  requireAuthentication: false,
};

const security: VaultSecurity = {
  async write(key, payload) {
    if (!(await SecureStore.isAvailableAsync())) throw new Error('Secure storage unavailable');
    await SecureStore.setItemAsync(key, payload, storageOptions);
  },
  read: (key) => SecureStore.getItemAsync(key, storageOptions),
  remove: (key) => SecureStore.deleteItemAsync(key, storageOptions),
  authenticate: (signal) => confirmVaultAuthentication(signal, async () => {
    const [hardware, level] = await Promise.all([
      LocalAuthentication.hasHardwareAsync(), LocalAuthentication.getEnrolledLevelAsync(),
    ]);
    const levels = LocalAuthentication.SecurityLevel;
    return {
      hardware,
      enrolled: level === levels.BIOMETRIC_STRONG ? 'strong' : level === levels.BIOMETRIC_WEAK ? 'weak' :
        level === levels.SECRET ? 'credential' : 'none',
      platform: Platform.OS, androidApi: Number(Platform.Version),
    };
  }, (allowDeviceFallback) => {
    if (AppState.currentState !== 'active') throw expiredView();
    return LocalAuthentication.authenticateAsync({
      promptMessage: 'Unlock protected QR',
      biometricsSecurityLevel: 'strong',
      disableDeviceFallback: !allowDeviceFallback,
    });
  }),
  foreground: () => AppState.currentState === 'active',
  onAppState(listener) {
    const subscription = AppState.addEventListener('change', listener);
    const blur = AppState.addEventListener('blur', () => listener('unfocused'));
    return () => { subscription.remove(); blur.remove(); };
  },
};

export function createMobileVaultRepository(db: SQLiteDatabase) {
  return createVaultRepository(db, security, {
    digest: (value) => digestStringAsync(CryptoDigestAlgorithm.SHA256, value),
    files: vaultImageFiles,
  });
}
