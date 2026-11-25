import type { QrCategory } from '../types/models';
import { validateExternalUrl } from './urlSecurity';
import { isPasswordWifi } from './wifiQr';

export const VAULT_PIN_LIMIT = 3;
export const VAULT_QR_BYTES = 1024;
export const VAULT_IMAGE_BYTES = 12 * 1024 * 1024;
export const VAULT_IMAGE_PIXELS = 24_000_000;

export const VAULT_CATEGORIES = {
  payment: 'Payments', wifi: 'Wi-Fi', loyalty: 'Loyalty / IDs', other: 'Other',
} satisfies Record<QrCategory, string>;

function publicPaymentLink(payload?: string) {
  if (!payload || /[?#]/.test(payload)) return false;
  const result = validateExternalUrl(payload);
  return result.status === 'VALID' && result.value.scheme === 'https';
}

export function needsVaultProtection(payload: string, category: QrCategory) {
  return isPasswordWifi(payload) || /^\s*(?:BEGIN[ \t]*:[ \t]*VCARD\b|000201\d|upi:|payto:|bitcoin:)/i.test(payload) ||
    (category === 'payment' && !publicPaymentLink(payload));
}

export function canPreserveVaultImage(category: QrCategory, payload?: string) {
  if (category === 'wifi' || (payload && /^\s*WIFI[ \t]*:/i.test(payload))) return false;
  if (category === 'payment') return publicPaymentLink(payload);
  return !payload || !needsVaultProtection(payload, category);
}

export function suggestedVaultCategory(payload?: string): QrCategory {
  return payload && /^\s*WIFI[ \t]*:/i.test(payload) ? 'wifi' : 'other';
}

export function partitionVaultRows<T extends { id: string; category: QrCategory; isPinned: boolean }>(
  rows: readonly T[], category: QrCategory | 'all',
) {
  const pinned = rows.filter((item) => item.isPinned).slice(0, VAULT_PIN_LIMIT);
  const shown = new Set(pinned.map(({ id }) => id));
  return {
    pinned,
    items: rows.filter((item) => (category === 'all' || item.category === category) && !shown.has(item.id)),
  };
}
