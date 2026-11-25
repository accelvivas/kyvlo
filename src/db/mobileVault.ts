import * as LocalAuthentication from 'expo-local-authentication';
import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import type { SQLiteDatabase } from 'expo-sqlite';
import { AppState } from 'react-native';

import { vaultImageFiles } from '../utils/vaultImageFiles';
import { createVaultRepository } from './vaultRepo';
import type { VaultSecurity } from './vaultSecrets';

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
  async authenticate() {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: 'Unlock protected QR',
      biometricsSecurityLevel: 'strong',
      disableDeviceFallback: false,
    });
    return result.success;
  },
  foreground: () => AppState.currentState === 'active',
  onAppState(listener) {
    const subscription = AppState.addEventListener('change', listener);
    return () => subscription.remove();
  },
};

export function createMobileVaultRepository(db: SQLiteDatabase) {
  return createVaultRepository(db, security, {
    digest: (value) => digestStringAsync(CryptoDigestAlgorithm.SHA256, value),
    files: vaultImageFiles,
  });
}
