import type { LinkDestination } from './urlSecurity';

const profiles: readonly [string, readonly string[], RegExp][] = [
  ['Facebook', ['facebook.com', 'm.facebook.com', 'fb.com'], /^\/(?:profile\.php\?id=\d+|[^/?#]+)(?:[/?#]|$)/],
  ['Messenger', ['m.me'], /^\/[\w.]+(?:[/?#]|$)/],
  ['Messenger', ['messenger.com'], /^\/t\/[\w.]+(?:[/?#]|$)/],
  ['Instagram', ['instagram.com'], /^\/[\w.]+(?:[/?#]|$)/],
  ['TikTok', ['tiktok.com'], /^\/@[\w.]+(?:[/?#]|$)/],
  ['LinkedIn', ['linkedin.com'], /^\/(?:in|company)\/[\w%-]+(?:[/?#]|$)/],
  ['GitHub', ['github.com'], /^\/[\w-]+(?:[/?#]|$)/],
  ['Steam', ['steamcommunity.com'], /^\/(?:id|profiles)\/[\w-]+(?:[/?#]|$)/],
  ['Discord', ['discord.com'], /^\/(?:users|invite)\/[\w-]+(?:[/?#]|$)/],
  ['Discord', ['discord.gg'], /^\/[\w-]+(?:[/?#]|$)/],
];

export function describeScanDestination(destination: LinkDestination): { kind: 'website' | 'social' | 'payment' | 'contact'; title: string } {
  if (destination.scheme === 'mailto') return { kind: 'contact', title: 'Email address detected' };
  if (destination.scheme === 'tel') return { kind: 'contact', title: 'Phone number detected' };
  if ('hostname' in destination && destination.scheme === 'https' && destination.preview === destination.hostname) {
    const host = destination.hostname.replace(/^www\./, '');
    const path = destination.href.replace(/^https:\/\/[^/?#]+/, '');
    if (host === 'paypal.me' && /^\/[a-z0-9]+(?:[/?#]|$)/i.test(path)) {
      return { kind: 'payment', title: 'PayPal.Me payment link' };
    }
    const profile = profiles.find(([, hosts, pattern]) => hosts.includes(host) && pattern.test(path));
    if (profile) return { kind: 'social', title: profile[0] + ' link detected' };
  }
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
