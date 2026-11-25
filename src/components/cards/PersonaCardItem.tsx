import { memo } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { GlassSurface, type GlassTarget } from '@/components/common/GlassSurface';
import { theme } from '@/constants/theme';
import type { MyCard } from '@/types/models';
import { getCardLinks, makeCardDraft, PERSONA_DETAILS, SOCIAL_LABELS } from '@/utils/cardIdentity';
import { validateExternalUrl, type LinkDestination } from '@/utils/urlSecurity';

import { CardAction, CardIcon } from './CardVisuals';

const monograms = { portfolio: '↗', linkedin: 'in', github: 'GH', instagram: 'IG', facebook: 'f',
  messenger: 'M', tiktok: '♪', discord: 'D', steam: 'S' } as Partial<Record<string, string>>;
const finish = { tint: theme.cardDeck.frost, fallback: theme.cardDeck.material };

export const PersonaCardItem = memo(function PersonaCardItem({ card, position, count, target, onEdit, onLink }: {
  card: MyCard; position: number; count: number; target: GlassTarget; onEdit: () => void;
  onLink: (destination: LinkDestination) => void;
}) {
  const persona = PERSONA_DETAILS[card.persona];
  const accent = theme.colors.persona[card.persona];
  const draft = makeCardDraft(card);
  const links = getCardLinks(card);
  const { width } = useWindowDimensions();
  const rows = [
    ...(links.find((link) => link.key === 'portfolio') ? [{ key: 'portfolio', label: 'Portfolio', handle: '' }] : []),
    ...persona.socials.flatMap((key) => draft[key] ? [{ key, label: SOCIAL_LABELS[key], handle: draft[key] }] : []),
  ];

  return (
    <GlassSurface radius={29} variant="quiet" blurEnabled intensity="soft" target={target} finish={finish}
      style={[styles.card, width < 360 && styles.compact, { borderColor: accent + 'B8' }]}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%">
          <Defs><LinearGradient id="personaLight" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={accent} stopOpacity=".32" />
            <Stop offset=".29" stopColor={accent} stopOpacity=".04" />
            <Stop offset=".69" stopColor={accent} stopOpacity="0" />
            <Stop offset="1" stopColor={accent} stopOpacity=".35" />
          </LinearGradient></Defs>
          <Rect width="100%" height="100%" fill="url(#personaLight)" />
        </Svg>
      </View>
      <View pointerEvents="none" style={[styles.edge, { backgroundColor: accent }]} />
      <View style={styles.header}>
        <View style={[styles.badge, { backgroundColor: accent + '43', borderColor: accent + '99' }]}>
          <CardIcon name={card.persona} size={25} />
        </View>
        <View style={styles.headerCopy}>
          <Text style={[styles.persona, { color: accent }]}>{persona.label}</Text>
          <Text accessibilityLiveRegion="polite" accessibilityLabel={persona.label + ', ' + position + ' of ' + count} style={styles.position}>
            {position} of {count}
          </Text>
        </View>
      </View>
      <View style={styles.identity}>
        <Text accessibilityRole="header" style={styles.name}>{card.fullName || card.title || 'Set up this identity'}</Text>
        {!!card.subtitle && <Text style={styles.secondary}>{card.subtitle}</Text>}
      </View>
      {!!rows.length && <View style={styles.links}>
        {rows.map(({ key, label, handle }) => {
          const link = links.find((entry) => entry.key === key);
          const result = link ? validateExternalUrl(link.url) : null;
          const destination = result?.status === 'VALID' ? result.value : null;
          const content = <>
            <View style={[styles.platform, { backgroundColor: accent + '36' }]}><Text style={styles.monogram}>{monograms[key]}</Text></View>
            <Text numberOfLines={1} style={styles.linkCopy}>
              <Text style={styles.linkLabel}>{label}</Text>{handle ? ' · ' + handle : ''}
            </Text>
            {destination && <CardIcon name="external" size={17} color={theme.colors.textMuted} />}
          </>;
          return destination ? <Pressable key={key} accessibilityRole="button"
            accessibilityLabel={'Review ' + label + ' link' + (handle ? ', ' + handle : '')}
            onPress={() => onLink(destination)} style={({ pressed }) => [styles.linkRow, pressed && styles.pressed]}>
            {content}
          </Pressable> : <View key={key} style={styles.linkRow}>{content}</View>;
        })}
      </View>}
      <CardAction label={card.fullName ? 'Edit card' : 'Set up card'} icon="edit" onPress={onEdit} style={styles.edit} />
    </GlassSurface>
  );
});

const styles = StyleSheet.create({
  card: { padding: 20, gap: 14, borderWidth: 1 },
  compact: { padding: 15, gap: 11 },
  edge: { height: 2, width: '58%', alignSelf: 'center', position: 'absolute', top: 0, borderRadius: 2, opacity: 0.8 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  headerCopy: { flex: 1, gap: 3 },
  badge: { width: 49, height: 49, borderRadius: 15, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  persona: { ...theme.typography.heading, fontWeight: '700' },
  position: { ...theme.typography.secondary, color: theme.colors.textMuted },
  identity: { gap: 3 },
  name: { ...theme.typography.largeTitle, color: theme.colors.text, fontWeight: '700' },
  secondary: { ...theme.typography.body, color: theme.colors.textMuted },
  links: { gap: 6, borderTopColor: theme.glass.border, borderTopWidth: 1, paddingTop: 9 },
  linkRow: { minHeight: 44, borderRadius: 14, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 9,
    paddingVertical: 5, backgroundColor: theme.cardDeck.control, borderWidth: 1, borderColor: theme.glass.border },
  platform: { width: 26, height: 26, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  monogram: { fontSize: 12, fontWeight: '800', color: theme.colors.text },
  linkCopy: { ...theme.typography.secondary, flex: 1, color: theme.colors.text },
  linkLabel: { fontWeight: '700' },
  edit: { borderColor: theme.glass.border },
  pressed: { opacity: 0.72 },
});
