export const PERSONAS = ['professional', 'social', 'gaming'] as const;
export type Persona = (typeof PERSONAS)[number];

export const QR_CATEGORIES = ['payment', 'wifi', 'loyalty', 'other'] as const;
export type QrCategory = (typeof QR_CATEGORIES)[number];

export const RENDER_TYPES = ['vector', 'image'] as const;
export type RenderType = (typeof RENDER_TYPES)[number];

export const CARD_MODES = ['vcard', 'primary_link'] as const;
export type CardMode = (typeof CARD_MODES)[number];

export const CONTACT_FILTER_TAGS = ['Work', 'School', 'Personal', 'Gaming'] as const;
export const RELATIONSHIP_TAGS = [...CONTACT_FILTER_TAGS, 'Other'] as const;
export type RelationshipTag = (typeof RELATIONSHIP_TAGS)[number];

export const SOCIAL_PLATFORMS = [
  'linkedin', 'instagram', 'facebook', 'x', 'tiktok', 'youtube', 'github', 'discord', 'twitch', 'other', 'messenger', 'steam',
] as const;
export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];

export type SocialLink = { platform: SocialPlatform; value: string; numericUserId?: string };
export type CardPrimaryLink = SocialPlatform | 'portfolio';

export type MyCardRow = {
  id: string; persona: string; title: string; full_name: string; subtitle: string | null;
  phone: string | null; email: string | null; website_url: string | null; socials_json: string;
  default_mode: string; primary_link_platform: string | null; primary_link_key: string | null; accent_color: string;
  sort_order: number; updated_at: string;
};

export type VaultQrRow = {
  id: string; title: string; category: string; render_type: string; payload_ref: string;
  image_uri: string | null; is_sensitive: number; is_pinned: number; created_at: string; payment_brand?: string | null;
};

export type SavedContactRow = {
  id: string; full_name: string; subtitle: string | null; phone: string | null; email: string | null;
  primary_url: string | null; socials_json: string | null; raw_payload: string | null;
  note: string | null; relationship_tag: string; vcard_details_json: string | null; created_at: string;
};

export type ContactVCardDetails = {
  name?: { family?: string; given?: string; additional?: string; prefix?: string; suffix?: string };
  phones?: string[];
  emails?: string[];
  urls?: string[];
};

export type MyCard = {
  id: string; persona: Persona; title: string; fullName: string; subtitle: string | null;
  phone: string | null; email: string | null; websiteUrl: string | null; socials: SocialLink[];
  defaultMode: CardMode; primaryLinkPlatform: CardPrimaryLink | null; accentColor: string;
  sortOrder: number; updatedAt: string; dataWarnings: string[];
};

export type PaymentBrand = 'gcash' | 'gotyme' | 'maribank';

export type VaultQr = {
  id: string; title: string; category: QrCategory; renderType: RenderType;
  imageUri: string | null; isSensitive: boolean; isPinned: boolean; createdAt: string; paymentBrand?: PaymentBrand;
};

export type SavedContact = {
  id: string; fullName: string; subtitle: string | null; phone: string | null; email: string | null;
  primaryUrl: string | null; socials: SocialLink[] | null; rawPayload: string | null;
  note: string | null; categoryTag: RelationshipTag; createdAt: string; dataWarnings: string[];
  vcardDetails: ContactVCardDetails | null;
};

export type UpdateCardInput = {
  title?: string; fullName?: string; subtitle?: string | null; phone?: string | null;
  email?: string | null; websiteUrl?: string | null; socials?: SocialLink[];
  defaultMode?: CardMode; primaryLinkPlatform?: CardPrimaryLink | null; accentColor?: string;
};

export type VaultQrContent =
  | { renderType: 'vector'; payload: string; isSensitive?: boolean }
  | { renderType: 'image'; sourceUri: string; decodedPayload?: string; publicConfirmed: boolean; isSensitive?: boolean };

export type UpdateVaultQrInput = VaultQrContent & { title: string; category: QrCategory };
export type CreateVaultQrInput = UpdateVaultQrInput & { isPinned?: boolean };

export type CreateContactInput = {
  id?: string; fullName: string; subtitle?: string | null; phone?: string | null; email?: string | null;
  primaryUrl?: string | null; socials?: SocialLink[] | null; rawPayload?: string | null;
  note?: string | null; categoryTag?: RelationshipTag; createdAt?: string;
  vcardDetails?: ContactVCardDetails | null;
};

export type UpdateContactInput = Partial<Omit<CreateContactInput, 'id' | 'createdAt'>>;
