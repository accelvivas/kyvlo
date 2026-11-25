export type VaultErrorCode =
  | 'invalid_input' | 'protected_image' | 'not_found' | 'database' | 'storage'
  | 'cleanup_pending' | 'cancelled' | 'authentication_denied' | 'authentication_unavailable'
  | 'authentication_cancelled' | 'capture_unavailable' | 'view_expired' | 'secret_unavailable'
  | 'pin_limit' | 'duplicate' | 'image_unavailable' | 'image_too_large' | 'disk_space';

export class VaultError extends Error {
  constructor(public readonly code: VaultErrorCode, message: string, public readonly itemId?: string) {
    super(message);
    this.name = 'VaultError';
  }
}

export type VaultSecurity = {
  write(key: string, payload: string): Promise<void>;
  read(key: string): Promise<string | null>;
  remove(key: string): Promise<void>;
  authenticate(signal: AbortSignal): Promise<boolean>;
  foreground(): boolean;
  onAppState(listener: (state: string) => void): () => void;
};

export { isPasswordWifi } from '../utils/wifiQr';

export function isVaultKey(key: unknown): key is string {
  return typeof key === 'string' && /^vault_secret_[a-z0-9-]+\.[a-z0-9-]+$/i.test(key);
}

export function expiredView() {
  return new VaultError('view_expired', 'This view has closed. Open the item and authenticate again.');
}
