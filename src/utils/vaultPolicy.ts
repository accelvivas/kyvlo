import type { QrCategory } from '../types/models';
import { validateExternalUrl } from './urlSecurity';
import { isPasswordWifi, parseWifiQr } from './wifiQr';

export const VAULT_PIN_LIMIT = 3;
export const VAULT_QR_BYTES = 1024;
export const VAULT_IMAGE_BYTES = 12 * 1024 * 1024;
export const VAULT_IMAGE_PIXELS = 24_000_000;

export const VAULT_CATEGORIES = {
  payment: 'Payments', wifi: 'Wi-Fi', loyalty: 'Loyalty / IDs', other: 'Other',
} satisfies Record<QrCategory, string>;

export function safeVaultTitle(title: string, payload: string, sensitive: boolean) {
  if (!sensitive) return title;
  const network = /^\s*WIFI\s*:/i.test(payload) ? parseWifiQr(payload) : null;
  const password = network?.status === 'VALID' ? network.value.password : undefined;
  return title.includes(payload.trim()) || (password && title.includes(password)) || needsVaultProtection(title, 'other')
    ? 'Protected QR' : title;
}

export function needsVaultProtection(payload: string, category: QrCategory) {
  return category === 'payment' || category === 'loyalty' ||
    isPasswordWifi(payload) || /^\s*(?:BEGIN[ \t]*:[ \t]*VCARD\b|000201\d|upi:|payto:|bitcoin:|mailto:|tel:)/i.test(payload) ||
    /^\s*https?:\/\/(?:www\.)?paypal\.me(?=[:/?#]|$)/i.test(payload) ||
    (/^\s*https?:/i.test(payload) && /[?#]/.test(payload));
}

export function canPreserveVaultImage(category: QrCategory, payload?: string) {
  if (category !== 'other' || !payload || needsVaultProtection(payload, category)) return false;
  const result = validateExternalUrl(payload);
  return result.status === 'VALID' && result.value.scheme === 'https';
}

export function suggestedVaultCategory(payload?: string): QrCategory {
  if (payload && /^\s*WIFI[ \t]*:/i.test(payload)) return 'wifi';
  if (payload && /^\s*(?:000201\d|upi:|payto:|bitcoin:)/i.test(payload)) return 'payment';
  return 'other';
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
