import { CONTROL, failure, valid, type ProtocolResult } from '../utils/protocolResult';

export const SOCIAL_URL_PRESETS = {
  linkedin: 'https://linkedin.com/in/',
  github: 'https://github.com/',
  facebook: 'https://facebook.com/',
  messenger: 'https://m.me/',
  instagram: 'https://instagram.com/',
  tiktok: 'https://tiktok.com/@',
  discord: 'https://discord.com/users/',
  steam: 'https://steamcommunity.com/id/',
} as const;

export type SocialPreset = keyof typeof SOCIAL_URL_PRESETS;
export const SOCIAL_LABELS: Record<SocialPreset, string> = {
  linkedin: 'LinkedIn', github: 'GitHub', facebook: 'Facebook', messenger: 'Messenger',
  instagram: 'Instagram', tiktok: 'TikTok', discord: 'Discord', steam: 'Steam',
};
export type SocialInput =
  | { platform: Exclude<SocialPreset, 'discord'>; handle: string }
  | { platform: 'discord'; handle: string; numericUserId?: string };
export type NormalizedSocial = { platform: SocialPreset; handle: string; url?: string; numericUserId?: string };

const HANDLES = {
  linkedin: /^[a-z0-9][a-z0-9-]{1,98}[a-z0-9]$/i,
  github: /^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){0,38}$/i,
  facebook: /^[a-z0-9][a-z0-9.]{0,48}[a-z0-9]$/i,
  messenger: /^[a-z0-9][a-z0-9.]{0,48}[a-z0-9]$/i,
  instagram: /^[a-z0-9_](?:[a-z0-9_.]{0,28}[a-z0-9_])?$/i,
  tiktok: /^[a-z0-9_](?:[a-z0-9_.]{0,22}[a-z0-9_])?$/i,
  discord: /^(?:[a-z0-9_.]{2,32}|[a-z0-9_.]{2,28}#[0-9]{4})$/i,
  steam: /^[a-z0-9_-]{2,32}$/i,
} satisfies Record<SocialPreset, RegExp>;

export function isDiscordUserId(value: unknown): value is string {
  return typeof value === 'string' && /^[1-9][0-9]{16,19}$/.test(value) &&
    (value.length < 20 || value <= '18446744073709551615');
}

export function normalizeSocial(input: SocialInput): ProtocolResult<NormalizedSocial> {
  const { platform } = input;
  if (!Object.hasOwn(SOCIAL_URL_PRESETS, platform)) return failure('UNSUPPORTED', 'This social platform is unsupported.', 'platform');
  if (input.handle.length > 128) return failure('OVER_LIMIT', 'This handle is too long.', 'handle');
  if (CONTROL.test(input.handle)) return failure('MALFORMED', 'The handle contains invalid characters.', 'handle');
  const handle = input.handle.trim().replace(/^@/, '');
  if (!handle) return failure('EMPTY', 'Enter a social handle.', 'handle');
  if (!HANDLES[platform].test(handle) || handle.includes('..')) {
    return failure('MALFORMED', 'Enter the platform handle without a URL or path.', 'handle');
  }
  if (platform === 'discord') {
    const id = input.numericUserId;
    if (id === undefined || id === '') return valid({ platform, handle });
    if (!isDiscordUserId(id)) {
      return failure('MALFORMED', 'Enter a valid numeric Discord user ID.', 'numericUserId');
    }
    return valid({ platform, handle, numericUserId: id, url: SOCIAL_URL_PRESETS.discord + encodeURIComponent(id) });
  }
  return valid({ platform, handle, url: SOCIAL_URL_PRESETS[platform] + encodeURIComponent(handle) });
}
