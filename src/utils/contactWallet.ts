import type { CreateContactRecord } from 'expo-contacts';

import { normalizeSocial, SOCIAL_URL_PRESETS, type SocialPreset } from '../constants/socials';
import type { CreateContactInput, SocialLink } from '../types/models';
import { containsWifiSecret } from './contactSearch';
import { CONTROL } from './protocolResult';
import { validateExternalUrl } from './urlSecurity';
import type { VCard } from './vcard';

export const CONTACT_SOCIALS = [
  ['linkedin', 'LinkedIn'], ['github', 'GitHub'], ['facebook', 'Facebook'], ['messenger', 'Messenger'],
  ['instagram', 'Instagram'], ['tiktok', 'TikTok'], ['discord', 'Discord'], ['steam', 'Steam'],
] as const;

export function webContactLink(value?: string | null) {
  if (!value) return;
  const result = validateExternalUrl(value);
  if (result.status === 'VALID' && (result.value.scheme === 'http' || result.value.scheme === 'https')) return result.value;
}

function socialFromUrl(value: string): SocialLink | undefined {
  const url = webContactLink(value);
  if (!url || /[?#]/.test(url.href)) return;
  const href = url.href.replace(/^https?:\/\/(?:www\.)?/i, 'https://').replace(/\/$/, '');
  for (const [platform] of CONTACT_SOCIALS) {
    const prefix = SOCIAL_URL_PRESETS[platform];
    if (platform === 'discord' || !href.startsWith(prefix)) continue;
    try {
      const result = normalizeSocial({ platform, handle: decodeURIComponent(href.slice(prefix.length)) });
      if (result.status === 'VALID') return { platform, value: result.value.handle };
    } catch {
      return;
    }
  }
}

export function contactFromVCard(contact: VCard): CreateContactInput {
  const safe = (value?: string) => value && !containsWifiSecret(value) ? value : undefined;
  const urls = (contact.urls ?? []).filter((url) => safe(url));
  const socials = new Map<SocialPreset, SocialLink>();
  const websites = urls.filter((url) => {
    const social = socialFromUrl(url);
    if (!social || socials.has(social.platform as SocialPreset)) return true;
    socials.set(social.platform as SocialPreset, social);
    return false;
  });
  return {
    fullName: safe(contact.fullName) ?? '', subtitle: safe(contact.title) ?? null, phone: contact.phones?.[0] ?? null,
    email: contact.emails?.[0] ?? null, primaryUrl: websites[0] ?? null,
    note: safe(contact.note) ?? null, socials: [...socials.values()],
    vcardDetails: {
      name: Object.fromEntries(Object.entries(contact.name).filter(([, value]) => safe(value))),
      phones: contact.phones?.slice(1), emails: contact.emails?.slice(1), urls: websites.slice(1),
    },
  };
}

type ContactField = 'fullName' | 'subtitle' | 'phone' | 'email' | 'primaryUrl' | 'note' | 'discordId';
export type ContactDraft = Record<ContactField, string> & { tag: NonNullable<CreateContactInput['categoryTag']>; handles: Partial<Record<SocialPreset, string>> };
export type ContactErrors = Partial<Record<ContactField | SocialPreset, string>>;

export function contactDraft(input: CreateContactInput): ContactDraft {
  return {
    fullName: input.fullName, subtitle: input.subtitle ?? '', phone: input.phone ?? '', email: input.email ?? '',
    primaryUrl: input.primaryUrl ?? '', note: input.note ?? '', tag: input.categoryTag ?? 'Personal',
    handles: Object.fromEntries((input.socials ?? []).map((item) => [item.platform, item.value])),
    discordId: input.socials?.find((item) => item.platform === 'discord')?.numericUserId ?? '',
  };
}

const validPhone = (value: string) => /^\+?[0-9 ().-]+$/.test(value) && /\d/.test(value) && value.length <= 64;
const validEmail = (value: string) => /^[^%\s]+$/.test(value) && validateExternalUrl('mailto:' + value).status === 'VALID';
export function validateContact(draft: ContactDraft, initial: CreateContactInput) {
  const errors: ContactErrors = {};
  const fullName = draft.fullName.trim();
  const subtitle = draft.subtitle.trim();
  const phone = draft.phone.trim();
  const email = draft.email.trim();
  const primaryUrl = draft.primaryUrl.trim();
  const note = draft.note.trim() ? draft.note : null;
  if (!fullName) errors.fullName = 'Enter a name.';
  else if (fullName.length > 4096 || CONTROL.test(draft.fullName)) errors.fullName = 'Enter a name on one line.';
  if (CONTROL.test(draft.subtitle) || subtitle.length > 4096) errors.subtitle = 'Enter a role on one line.';
  if (phone && !validPhone(phone)) errors.phone = 'Enter a phone number.';
  if (containsWifiSecret(fullName)) errors.fullName = 'Enter a name without a Wi-Fi QR payload.';
  if (containsWifiSecret(subtitle)) errors.subtitle = 'Enter a role without a Wi-Fi QR payload.';
  if (email && !validEmail(email)) errors.email = 'Enter a valid email address.';
  if (primaryUrl && !webContactLink(draft.primaryUrl)) errors.primaryUrl = 'Enter a valid HTTP or HTTPS link.';
  if (draft.note.length > 4096) errors.note = 'Use up to 4096 characters.';
  else if (note && (containsWifiSecret(note) || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/.test(note))) {
    errors.note = 'Use plain text without a Wi-Fi QR payload.';
  }

  const socials = (initial.socials ?? []).filter(({ platform }) => !Object.hasOwn(SOCIAL_URL_PRESETS, platform));
  for (const [platform] of CONTACT_SOCIALS) {
    const handle = draft.handles[platform] ?? '';
    const numericUserId = platform === 'discord' ? draft.discordId.trim() : undefined;
    if (!handle.trim() && !numericUserId) continue;
    const result = normalizeSocial(platform === 'discord' ? { platform, handle, numericUserId } : { platform, handle });
    if (result.status !== 'VALID') {
      errors[platform === 'discord' && result.field === 'numericUserId' ? 'discordId' : platform] = result.message;
    } else {
      socials.push({ platform, value: result.value.handle, ...(result.value.numericUserId ? { numericUserId: result.value.numericUserId } : {}) });
    }
  }
  const unchanged = contactDraft(initial);
  const input: CreateContactInput = {
    fullName, subtitle: subtitle || null, phone: phone || null, email: email || null,
    primaryUrl: primaryUrl || null, categoryTag: draft.tag, socials: socials.length ? socials : null,
    note: draft.note === unchanged.note ? initial.note ?? null : note,
    vcardDetails: initial.vcardDetails
      ? { ...initial.vcardDetails, name: fullName === initial.fullName.trim() ? initial.vcardDetails.name : undefined }
      : null,
  };
  return { errors, input };
}

export function contactSocialActions(socials: SocialLink[] | null) {
  return CONTACT_SOCIALS.flatMap(([platform, label]) => {
    const item = socials?.find((entry) => entry.platform === platform);
    if (!item) return [];
    const result = normalizeSocial(platform === 'discord'
      ? { platform, handle: item.value, numericUserId: item.numericUserId }
      : { platform, handle: item.value });
    if (result.status !== 'VALID') return [];
    return [{ platform, label, handle: result.value.handle, destination: webContactLink(result.value.url) }];
  });
}

export function contactInitials(fullName: string) {
  return fullName.trim().split(/\s+/).slice(0, 2).map((part) => Array.from(part)[0] ?? '').join('').toUpperCase() || '?';
}

export function nativeContactData(contact: CreateContactInput): CreateContactRecord {
  const name = contact.vcardDetails?.name;
  const phones = [...new Set([contact.phone, ...contact.vcardDetails?.phones ?? []])];
  const emails = [...new Set([contact.email, ...contact.vcardDetails?.emails ?? []])];
  const safeSocials = contactSocialActions(contact.socials ?? null);
  const urls = [...new Set([
    webContactLink(contact.primaryUrl)?.href,
    ...(contact.vcardDetails?.urls ?? []).map((url) => webContactLink(url)?.href),
    ...safeSocials.map(({ destination }) => destination?.href),
  ])];
  return {
    givenName: name?.given || (name?.family ? undefined : contact.fullName), familyName: name?.family || undefined,
    middleName: name?.additional || undefined, prefix: name?.prefix || undefined, suffix: name?.suffix || undefined,
    jobTitle: contact.subtitle ?? undefined,
    phones: phones.flatMap((number) => number && validPhone(number) ? [{ number, label: 'other' }] : []),
    emails: emails.flatMap((address) => address && validEmail(address) ? [{ address, label: 'other' }] : []),
    urlAddresses: urls.flatMap((url) => url ? [{ url, label: 'other' }] : []),
  };
}

export async function exportContact(contact: CreateContactInput, open?: (value: CreateContactRecord) => Promise<boolean>) {
  if (!open) return 'unavailable';
  try {
    return await open(nativeContactData(contact)) ? 'created' : 'canceled';
  } catch (error) {
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
    const message = error instanceof Error ? error.message : '';
    return /denied|restrict|security|permission/i.test(code + ' ' + message) ? 'denied' : 'unavailable';
  }
}
