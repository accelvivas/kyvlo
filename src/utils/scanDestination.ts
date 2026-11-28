import { SOCIAL_LABELS, type SocialPreset } from '../constants/socials';
import { validateExternalUrl, type LinkDestination } from './urlSecurity';

const profiles: readonly [SocialPreset, readonly string[], RegExp][] = [
  ['facebook', ['facebook.com', 'm.facebook.com', 'fb.com'], /^\/(?:profile\.php\?id=\d+|[^/?#]+)(?:[/?#]|$)/],
  ['messenger', ['m.me'], /^\/[\w.]+(?:[/?#]|$)/],
  ['messenger', ['messenger.com'], /^\/t\/[\w.]+(?:[/?#]|$)/],
  ['instagram', ['instagram.com'], /^\/[\w.]+(?:[/?#]|$)/],
  ['tiktok', ['tiktok.com'], /^\/@[\w.]+(?:[/?#]|$)/],
  ['linkedin', ['linkedin.com'], /^\/(?:in|company)\/[\w%-]+(?:[/?#]|$)/],
  ['github', ['github.com'], /^\/[\w-]+(?:[/?#]|$)/],
  ['steam', ['steamcommunity.com'], /^\/(?:id|profiles)\/[\w-]+(?:[/?#]|$)/],
  ['discord', ['discord.com'], /^\/(?:users|invite)\/[\w-]+(?:[/?#]|$)/],
  ['discord', ['discord.gg'], /^\/[\w-]+(?:[/?#]|$)/],
];

function httpsHostAndPath(destination: LinkDestination) {
  if (destination.scheme !== 'https' || destination.idn || destination.preview !== destination.hostname) return;
  return { host: destination.hostname.replace(/^www\./, ''), path: destination.href.replace(/^https:\/\/[^/?#]+/, '') };
}

export function scanProfilePlatform(destination: LinkDestination): SocialPreset | undefined {
  const location = httpsHostAndPath(destination);
  if (!location) return;
  return profiles.find(([, hosts, pattern]) => hosts.includes(location.host) && pattern.test(location.path))?.[0];
}

export function qrProfilePlatform(value: string): SocialPreset | undefined {
  const result = validateExternalUrl(value);
  if (result.status === 'VALID') return scanProfilePlatform(result.value);
}

export function describeScanDestination(destination: LinkDestination): { kind: 'website' | 'social' | 'payment' | 'contact'; title: string } {
  if (destination.scheme === 'mailto') return { kind: 'contact', title: 'Email address detected' };
  if (destination.scheme === 'tel') return { kind: 'contact', title: 'Phone number detected' };
  const location = httpsHostAndPath(destination);
  if (location?.host === 'paypal.me' && /^\/[a-z0-9]+(?:[/?#]|$)/i.test(location.path)) return { kind: 'payment', title: 'PayPal.Me payment link' };
  const platform = scanProfilePlatform(destination);
  if (platform) return { kind: 'social', title: SOCIAL_LABELS[platform] + ' link detected' };
  return { kind: 'website', title: 'Website detected' };
}

export function isStructuredPaymentQr(payload: string) {
  if (!payload.startsWith('000201') || !/6304[0-9a-f]{4}$/i.test(payload)) return false;
  const fields = new Map<string, string>();
  for (let offset = 0; offset < payload.length;) {
    const header = payload.slice(offset, offset + 4);
    if (!/^\d{4}$/.test(header)) return false;
    const id = header.slice(0, 2);
    const length = Number(header.slice(2));
    const end = offset + 4 + length;
    if (!length || end > payload.length || fields.has(id) || (id === '63' && end !== payload.length)) return false;
    fields.set(id, payload.slice(offset + 4, end));
    offset = end;
  }
  if (!fields.has('63') || !/^\d{3}$/.test(fields.get('53') ?? '') ||
      !/^[A-Z]{2}$/.test(fields.get('58') ?? '') ||
      !Array.from(fields.keys()).some((id) => Number(id) >= 2 && Number(id) <= 51)) return false;
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(payload.slice(0, -4))) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) crc = ((crc << 1) ^ (crc & 0x8000 ? 0x1021 : 0)) & 0xffff;
  }
  return crc === Number.parseInt(payload.slice(-4), 16);
}
