import { StyleSheet, Text, View } from 'react-native';

import { GlassAction } from '@/components/common/GlassAction';
import { GlassSurface } from '@/components/common/GlassSurface';
import { theme } from '@/constants/theme';
import type { MyCard } from '@/types/models';
import { PERSONA_DETAILS, SOCIAL_LABELS } from '@/utils/cardIdentity';

const legacyAccent = {
  professional: '#4B8DFF', social: '#A77BF3', gaming: '#36B58A',
};

export function PersonaCardItem({ card, onEdit }: { card: MyCard; onEdit: () => void }) {
  const persona = PERSONA_DETAILS[card.persona];
  const accent = /^#[0-9a-f]{6}$/i.test(card.accentColor) && card.accentColor !== legacyAccent[card.persona]
    ? card.accentColor : theme.colors.persona[card.persona];
  const socials = persona.socials.flatMap((platform) => {
    const link = card.socials.find((entry) => entry.platform === platform && entry.value);
    return link ? [{ platform, value: link.value }] : [];
  });

  return (
    <GlassSurface variant="quiet" radius={18} style={styles.card}>
      <View style={[styles.rule, { backgroundColor: accent }]} />
      <Text style={[styles.persona, { color: theme.colors.persona[card.persona] }]}>{persona.label}</Text>
      <Text accessibilityRole="header" style={styles.name}>{card.fullName || card.title || 'Set up this identity'}</Text>
      {!!card.subtitle && <Text style={styles.secondary}>{card.subtitle}</Text>}
      {socials.length > 0 && (
        <View style={styles.chips}>
          {socials.map(({ platform, value }) => (
            <Text key={platform} style={styles.chip}>{SOCIAL_LABELS[platform]} · {value}</Text>
          ))}
        </View>
      )}
      <GlassAction label={card.fullName ? 'Edit card' : 'Set up card'} onPress={onEdit} />
    </GlassSurface>
  );
}

const styles = StyleSheet.create({
  card: { padding: theme.spacing.comfortable, gap: theme.spacing.compact },
  rule: { width: theme.spacing.xl, height: 2, borderRadius: theme.radius.sm },
  persona: { ...theme.typography.secondary, fontWeight: '600' },
  name: { ...theme.typography.title, color: theme.colors.text },
  secondary: { ...theme.typography.body, color: theme.colors.textMuted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs },
  chip: {
    ...theme.typography.caption, color: theme.colors.text, backgroundColor: theme.colors.surfaceRaised,
    paddingHorizontal: theme.spacing.sm, paddingVertical: theme.spacing.xs, borderRadius: theme.radius.sm, maxWidth: '100%',
  },
});
