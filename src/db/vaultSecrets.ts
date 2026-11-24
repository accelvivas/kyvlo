export type VaultErrorCode =
  | 'invalid_input' | 'protected_image' | 'not_found' | 'database' | 'storage'
  | 'cleanup_pending' | 'cancelled' | 'authentication_denied' | 'view_expired' | 'secret_unavailable';

export class VaultError extends Error {
  constructor(public readonly code: VaultErrorCode, message: string) {
    super(message);
    this.name = 'VaultError';
  }
}

export type VaultSecurity = {
  write(key: string, payload: string): Promise<void>;
  read(key: string): Promise<string | null>;
  remove(key: string): Promise<void>;
  authenticate(): Promise<boolean>;
  foreground(): boolean;
  onAppState(listener: (state: string) => void): () => void;
};

export function isPasswordWifi(payload: string): boolean {
  const input = payload.trimStart();
  if (!/^WIFI:/i.test(input)) return false;
  // Honor escaped separators. Treat whitespace and escaped characters in P as password data.
  const fields = input.slice(5).match(/(?:\\[\s\S]|[^;\\]|\\$)+/g) ?? [];
  return fields.some((field) => /^\s*P\s*:[\s\S]+$/i.test(field));
}

export function isVaultKey(key: unknown): key is string {
  return typeof key === 'string' && /^vault_secret_[a-z0-9-]+\.[a-z0-9-]+$/i.test(key);
}

export function expiredView() {
  return new VaultError('view_expired', 'This view has closed. Open the item and authenticate again.');
}
