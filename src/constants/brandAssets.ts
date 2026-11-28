import { SOCIAL_LABELS, type SocialPreset } from './socials';
import { theme } from './theme';

export type BrandId = SocialPreset | 'gcash' | 'maya' | 'gotyme' | 'maribank';
export type BrandPlacement = 'profile' | 'editor' | 'destination' | 'payment';

type BrandAsset = {
  source: number;
  label: string;
  placements: readonly BrandPlacement[];
  lightSurface?: boolean;
  tileBackground?: string;
  roundedTileBacking?: boolean;
  minSize?: number;
};

// See docs/brand-assets.md for provenance and placement restrictions.
const assets: Partial<Record<BrandId, BrandAsset>> = {
  maribank: { source: require('../../assets/images/Maribank.png'), label: 'MariBank (SG)', placements: ['payment'],
    tileBackground: theme.colors.brandMark },
  github: { source: require('../../assets/images/GIthub.png'), label: SOCIAL_LABELS.github, placements: ['profile', 'editor', 'destination'] },
  tiktok: { source: require('../../assets/images/Tiktok.png'), label: SOCIAL_LABELS.tiktok, placements: ['profile', 'editor', 'destination'], lightSurface: true },
  steam: { source: require('../../assets/images/Steam.png'), label: SOCIAL_LABELS.steam, placements: ['profile', 'editor', 'destination'], lightSurface: true },
  gcash: { source: require('../../assets/images/GCash.jpg'), label: 'GCash', placements: ['payment'], roundedTileBacking: true },
  gotyme: { source: require('../../assets/images/GoTyme.jpg'), label: 'GoTyme', placements: ['payment'], roundedTileBacking: true },
  facebook: { source: require('../../assets/brands/facebook.png'), label: SOCIAL_LABELS.facebook, placements: ['profile'], lightSurface: true },
  messenger: { source: require('../../assets/brands/messenger.png'), label: SOCIAL_LABELS.messenger, placements: ['profile'], lightSurface: true },
  instagram: { source: require('../../assets/brands/instagram.png'), label: SOCIAL_LABELS.instagram,
    placements: ['profile', 'editor', 'destination'], minSize: 30 },
  linkedin: { source: require('../../assets/brands/linkedin.png'), label: SOCIAL_LABELS.linkedin, placements: ['profile'], lightSurface: true },
  discord: { source: require('../../assets/brands/discord.png'), label: SOCIAL_LABELS.discord,
    placements: ['profile', 'editor', 'destination'] },
};

export function getBrandAsset(brand: string | undefined, placement: BrandPlacement) {
  if (!brand || !Object.hasOwn(assets, brand)) return;
  const entry = assets[brand as BrandId];
  if (entry?.placements.includes(placement)) return entry;
}
