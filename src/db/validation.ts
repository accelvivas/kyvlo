import { RepositoryError } from './client';
import { isDiscordUserId } from '../constants/socials';
import { CARD_MODES, PERSONAS, QR_CATEGORIES, RELATIONSHIP_TAGS, RENDER_TYPES, SOCIAL_PLATFORMS } from '../types/models';
import type { CardMode, Persona, QrCategory, RelationshipTag, RenderType, SocialLink, SocialPlatform } from '../types/models';

const idPattern = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

export function assertId(value: string): string {
  if (typeof value !== 'string' || !idPattern.test(value)) throw new RepositoryError('invalid_input', 'ID must be 1-128 safe characters.');
  return value;
}

export function assertPayloadReference(value: string): string {
  try {
    return assertId(value);
  } catch (error) {
    throw new RepositoryError('invalid_input', 'payloadRef must be an opaque reference ID, not raw sensitive content.', { cause: error });
  }
}

export function createId(prefix: 'vault' | 'contact'): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  const suffix = uuid ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  return assertId(`${prefix}-${suffix}`);
}

export function text(value: unknown, field: string, max = 4096): string {
  if (typeof value !== 'string' || value.length > max) {
    throw new RepositoryError('invalid_input', `${field} must be a string no longer than ${max} characters.`);
  }
  return value;
}

export function nullableText(value: unknown, field: string, max = 4096): string | null {
  return value === null ? null : text(value, field, max);
}

export function isoTimestamp(value?: string): string {
  if (value === undefined) return new Date().toISOString();
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) throw new RepositoryError('invalid_input', 'Timestamp must be valid ISO-8601.');
  return parsed.toISOString();
}

export function assertStoredTimestamp(value: string, field: string): string {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value)) || !value.endsWith('Z')) {
    throw new RepositoryError('data_corruption', `${field} contains an invalid UTC timestamp.`);
  }
  return value;
}

function member<T extends string>(value: unknown, values: readonly T[], field: string): T {
  if (typeof value !== 'string' || !values.includes(value as T)) {
    throw new RepositoryError('invalid_input', `${field} has an unsupported value.`);
  }
  return value as T;
}

function storedMember<T extends string>(value: unknown, values: readonly T[], field: string): T {
  if (typeof value !== 'string' || !values.includes(value as T)) {
    throw new RepositoryError('data_corruption', `${field} contains an unsupported stored value.`);
  }
  return value as T;
}

export const persona = (value: unknown): Persona => member(value, PERSONAS, 'persona');
export const qrCategory = (value: unknown): QrCategory => member(value, QR_CATEGORIES, 'category');
export const renderType = (value: unknown): RenderType => member(value, RENDER_TYPES, 'renderType');
export const cardMode = (value: unknown): CardMode => member(value, CARD_MODES, 'defaultMode');
export const relationshipTag = (value: unknown): RelationshipTag => member(value, RELATIONSHIP_TAGS, 'categoryTag');
export const socialPlatform = (value: unknown): SocialPlatform => member(value, SOCIAL_PLATFORMS, 'platform');
export const storedPersona = (value: unknown): Persona => storedMember(value, PERSONAS, 'persona');
export const storedQrCategory = (value: unknown): QrCategory => storedMember(value, QR_CATEGORIES, 'category');
export const storedRenderType = (value: unknown): RenderType => storedMember(value, RENDER_TYPES, 'render_type');
export const storedCardMode = (value: unknown): CardMode => storedMember(value, CARD_MODES, 'default_mode');
export const storedRelationshipTag = (value: unknown): RelationshipTag => storedMember(value, RELATIONSHIP_TAGS, 'category_tag');
export const storedSocialPlatform = (value: unknown): SocialPlatform => storedMember(value, SOCIAL_PLATFORMS, 'primary_link_platform');

function readSocial(item: unknown): SocialLink {
  if (typeof item !== 'object' || item === null) throw new RepositoryError('invalid_input', 'Invalid social item.');
  const record = item as Record<string, unknown>;
  const platform = socialPlatform(record.platform);
  const value = text(record.value, 'social value', 2048);
  const id = record.numericUserId;
  if (id === undefined) return { platform, value };
  if (platform !== 'discord' || !isDiscordUserId(id)) {
    throw new RepositoryError('invalid_input', 'Invalid Discord user ID.');
  }
  return { platform, value, numericUserId: id };
}

export function serializeSocials(value: SocialLink[]): string {
  if (!Array.isArray(value)) throw new RepositoryError('invalid_input', 'socials must be an array.');
  return JSON.stringify(value.map(readSocial));
}

export function parseSocials(value: string | null): { socials: SocialLink[] | null; warning: boolean } {
  if (value === null) return { socials: null, warning: false };
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return { socials: [], warning: true };
    const socials = parsed.map(readSocial);
    return { socials, warning: false };
  } catch {
    return { socials: [], warning: true };
  }
}

export function storedBoolean(value: number, field: string): boolean {
  if (value !== 0 && value !== 1) throw new RepositoryError('data_corruption', `${field} must be 0 or 1.`);
  return value === 1;
}

export function escapeLike(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}
