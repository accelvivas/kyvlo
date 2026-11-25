import { normalizeSocial, type SocialPreset } from '../constants/socials';
import { PERSONAS, type CardPrimaryLink, type MyCard, type Persona, type SocialLink, type UpdateCardInput } from '../types/models';
import { CONTROL, failure, utf8Bytes, valid } from './protocolResult';
import { validateExternalUrl } from './urlSecurity';
import { serializeVCard } from './vcard';

export const PERSONA_DETAILS = {
  professional: { label: 'Professional', name: 'Full name', socials: ['linkedin', 'github'] },
  social: { label: 'Social', name: 'Display name', socials: ['facebook', 'messenger', 'instagram', 'tiktok'] },
  gaming: { label: 'Gaming', name: 'Gamer tag', socials: ['discord', 'steam'] },
} as const satisfies Record<Persona, { label: string; name: string; socials: readonly SocialPreset[] }>;

export const SOCIAL_LABELS: Record<SocialPreset, string> = {
  linkedin: 'LinkedIn', github: 'GitHub', facebook: 'Facebook', messenger: 'Messenger',
  instagram: 'Instagram', tiktok: 'TikTok', discord: 'Discord', steam: 'Steam',
};

export type CardField = 'name' | 'subtitle' | 'phone' | 'email' | 'portfolio' | SocialPreset | 'discordId';
export type CardDraft = Partial<Record<CardField, string>>;
export type CardFieldErrors = Partial<Record<CardField, string>>;
export type CardLink = { key: CardPrimaryLink; label: string; url: string };

export function orderPersonaCards(cards: readonly MyCard[]) {
  return PERSONAS.flatMap((persona) => {
    const card = cards.find((entry) => entry.persona === persona);
    return card ? [card] : [];
  });
}

export function makeCardDraft(card: MyCard): CardDraft {
  const draft: CardDraft = { name: card.fullName || card.title };
  if (card.persona !== 'gaming') draft.phone = card.phone ?? '';
  if (card.persona === 'professional') {
    draft.subtitle = card.subtitle ?? '';
    draft.email = card.email ?? '';
    draft.portfolio = card.websiteUrl ?? '';
  }
  for (const platform of PERSONA_DETAILS[card.persona].socials) {
    const social = card.socials.find((entry) => entry.platform === platform);
    draft[platform] = social?.value ?? '';
    if (platform === 'discord') draft.discordId = social?.numericUserId ?? '';
  }
  return draft;
}

function webUrl(input: string): string | undefined {
  const result = validateExternalUrl(input);
  if (result.status === 'VALID' && (result.value.scheme === 'http' || result.value.scheme === 'https')) {
    return result.value.href;
  }
}

function normalizeHandle(platform: SocialPreset, handle: string, discordId?: string) {
  return platform === 'discord' ? normalizeSocial({ platform, handle, numericUserId: discordId }) :
    normalizeSocial({ platform, handle });
}

export function getCardLinks(card: Pick<MyCard, 'persona' | 'websiteUrl' | 'socials'>): CardLink[] {
  const links: CardLink[] = [];
  const portfolio = card.persona === 'professional' && card.websiteUrl ? webUrl(card.websiteUrl) : undefined;
  if (portfolio) links.push({ key: 'portfolio', label: 'Portfolio', url: portfolio });
  for (const platform of PERSONA_DETAILS[card.persona].socials) {
    const saved = card.socials.find((entry) => entry.platform === platform);
    if (!saved) continue;
    const result = normalizeHandle(platform, saved.value, saved.numericUserId);
    if (result.status === 'VALID' && result.value.url) {
      const url = webUrl(result.value.url);
      if (url) links.push({ key: platform, label: SOCIAL_LABELS[platform], url });
    }
  }
  return links;
}

function validLabel(value: string, limit: number) {
  return !CONTROL.test(value) && Number.isFinite(utf8Bytes(value)) && [...value].length <= limit;
}

export function validateCardDraft(card: MyCard, draft: CardDraft): {
  errors: CardFieldErrors; previews: Partial<Record<CardField, string>>; update: UpdateCardInput;
} {
  const errors: CardFieldErrors = {};
  const previews: Partial<Record<CardField, string>> = {};
  const read = (field: CardField) => draft[field] ?? '';
  const name = read('name').trim();
  if (!name) errors.name = `Enter your ${PERSONA_DETAILS[card.persona].name.toLowerCase()}.`;
  else if (!validLabel(read('name'), 100)) errors.name = 'Use up to 100 characters without line breaks.';

  const update: UpdateCardInput = { fullName: name };
  const candidatePlatforms: readonly SocialPreset[] = PERSONA_DETAILS[card.persona].socials;
  const socials: SocialLink[] = card.socials.filter(({ platform }) => !candidatePlatforms.some((candidate) => candidate === platform));

  if (card.persona !== 'gaming') {
    const phone = read('phone').trim();
    if (CONTROL.test(read('phone')) || (phone && (!/^\+?[0-9 ().-]+$/.test(phone) ||
        validateExternalUrl('tel:' + phone.replace(/ /g, '')).status !== 'VALID'))) {
      errors.phone = 'Enter a phone number with 3–15 digits.';
    }
    update.phone = phone || null;
  }

  if (card.persona === 'professional') {
    const subtitle = read('subtitle').trim();
    const email = read('email').trim();
    const websiteUrl = read('portfolio').trim();
    if (!validLabel(read('subtitle'), 120)) errors.subtitle = 'Use up to 120 characters without line breaks.';
    if (CONTROL.test(read('email')) || (email && (email.includes('%') ||
        validateExternalUrl('mailto:' + email).status !== 'VALID'))) errors.email = 'Enter a valid email address.';
    const url = websiteUrl && webUrl(read('portfolio'));
    if (CONTROL.test(read('portfolio')) || (websiteUrl && !url)) errors.portfolio = 'Enter a valid HTTP or HTTPS URL.';
    if (url) previews.portfolio = url;
    Object.assign(update, { subtitle: subtitle || null, email: email || null, websiteUrl: websiteUrl || null });
  }

  for (const platform of candidatePlatforms) {
    const handle = read(platform);
    const discordId = platform === 'discord' ? read('discordId') : undefined;
    if (!handle.trim() && !CONTROL.test(handle)) {
      if (discordId) errors.discordId = 'Enter a Discord username before adding a user ID.';
      continue;
    }
    const result = normalizeHandle(platform, handle, discordId);
    if (result.status !== 'VALID') {
      errors[result.field === 'numericUserId' ? 'discordId' : platform] = result.message;
      continue;
    }
    const { handle: value, numericUserId, url } = result.value;
    socials.push({ platform, value, ...(numericUserId ? { numericUserId } : {}) });
    if (url) previews[platform] = url;
  }
  update.socials = socials;
  const links = getCardLinks({
    persona: card.persona,
    websiteUrl: update.websiteUrl === undefined ? card.websiteUrl : update.websiteUrl,
    socials,
  });
  if (card.primaryLinkPlatform && !links.some(({ key }) => key === card.primaryLinkPlatform)) update.primaryLinkPlatform = null;
  return { errors, previews, update };
}

export function getCardQr(card: MyCard) {
  if (!card.fullName.trim()) return failure('EMPTY', 'Set up this card before showing a QR.');
  const links = getCardLinks(card);
  if (card.defaultMode === 'primary_link') {
    const primary = links.find(({ key }) => key === card.primaryLinkPlatform);
    if (!primary) return failure('EMPTY', 'Choose a direct link for this card.');
    return utf8Bytes(primary.url) <= 1024 ? valid(primary.url) :
      failure('OVER_LIMIT', 'This link makes a dense QR. Use a shorter link.');
  }
  return serializeVCard({
    fullName: card.fullName,
    name: { given: card.fullName },
    phones: card.persona !== 'gaming' && card.phone ? [card.phone] : [],
    emails: card.persona === 'professional' && card.email ? [card.email] : [],
    urls: links.map(({ url }) => url),
    note: card.persona === 'professional' ? card.subtitle ?? undefined : undefined,
  });
}
