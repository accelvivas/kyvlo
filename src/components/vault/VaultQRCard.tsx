import { memo, useId, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';

import { CardIcon, type CardIconName } from '@/components/cards/CardVisuals';
import { BrandLogo } from '@/components/common/BrandLogo';
import { GlassSurface } from '@/components/common/GlassSurface';
import { theme } from '@/constants/theme';
import type { QrCategory } from '@/types/models';
import type { VaultSummary } from '@/utils/vaultCollection';
import { VAULT_CATEGORIES } from '@/utils/vaultPolicy';

export const vaultCategoryIcons: Record<QrCategory | 'all', CardIconName> = {
  all: 'grid', payment: 'payment', wifi: 'wifi', loyalty: 'loyalty', other: 'more',
};

const material = { tint: theme.vault.cardTint, fallback: theme.vault.cardTint };

export const VaultQRCard = memo(function VaultQRCard({ item, onOpen, onManage }: {
  item: VaultSummary; onOpen: (id: string) => void; onManage: (item: VaultSummary) => void;
}) {
  const [focused, setFocused] = useState(false);
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const motion = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  const accent = theme.vault.accent[item.category];
  const sheen = 'vault-sheen-' + useId().replace(/[^a-z0-9]/gi, '');
  const state = item.isSensitive ? 'Protected' : item.renderType === 'image' ? 'Original image' : 'QR code';
  const metadata = VAULT_CATEGORIES[item.category] + ' · ' + state;

  return (
    <Animated.View style={motion}>
      <Pressable accessibilityRole="button" accessibilityLabel={[item.title, metadata, item.isPinned && 'Pinned'].filter(Boolean).join(', ')}
        accessibilityHint="Opens QR details" accessibilityActions={[{ name: 'manage', label: 'Manage pin' }]}
        onAccessibilityAction={({ nativeEvent }) => { if (nativeEvent.actionName === 'manage') onManage(item); }}
        onLongPress={() => onManage(item)} onPress={() => onOpen(item.id)}
        onPressIn={() => { if (!reduced) scale.set(withTiming(0.985, { duration: 100 })); }}
        onPressOut={() => { if (!reduced) scale.set(withTiming(1, { duration: 145 })); }}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        style={({ pressed }) => [styles.touch, focused && styles.focus, pressed && styles.pressed]}>
        <GlassSurface variant="quiet" radius={22} finish={material} style={styles.card}>
          <View pointerEvents="none" style={StyleSheet.absoluteFill} importantForAccessibility="no-hide-descendants">
            <Svg width="100%" height="100%" viewBox="0 0 360 100" preserveAspectRatio="none" aria-hidden>
              <Defs>
                <LinearGradient id={sheen} x1="0%" y1="0%" x2="100%" y2="100%">
                  <Stop offset="0%" stopColor={accent} stopOpacity={0.18} />
                  <Stop offset="49%" stopColor={accent} stopOpacity={0} />
                  <Stop offset="78%" stopColor={theme.colors.persona.gaming} stopOpacity={0.045} />
                  <Stop offset="100%" stopColor={accent} stopOpacity={0.25} />
                </LinearGradient>
              </Defs>
              <Rect width="360" height="100" fill={'url(#' + sheen + ')'} />
              <Path d="M292 0H360V100H245C299 90 333 51 360 14V0Z" fill={theme.vault.facet} />
            </Svg>
          </View>
          <View style={[styles.tile, { borderColor: accent + '78', backgroundColor: accent + '28' }]}>
            <BrandLogo brand={item.paymentBrand} placement="payment" fallback={vaultCategoryIcons[item.category]}
              fallbackColor={accent} framed={false} size={item.paymentBrand ? 'large' : 'medium'} />
          </View>
          <View style={styles.copy}>
            <Text style={styles.title} numberOfLines={2}>{item.title}</Text>
            <View style={styles.meta}>
              {item.isSensitive && <CardIcon name="lock" size={14} color={accent} />}
              <Text style={styles.detail}>{metadata}</Text>
            </View>
          </View>
          <View style={styles.trailing}>
            {item.isPinned && <CardIcon name="pin" size={15} color={theme.colors.focus} />}
            <CardIcon name="right" size={20} color={theme.colors.textMuted} />
          </View>
        </GlassSurface>
      </Pressable>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  touch: { borderRadius: 23, borderWidth: 1, borderColor: theme.vault.cardStroke },
  focus: { borderColor: theme.colors.focus },
  pressed: { borderColor: theme.colors.focus, opacity: 0.9 },
  card: { minHeight: 92, paddingHorizontal: 14, paddingVertical: 13, flexDirection: 'row', gap: 13, alignItems: 'center' },
  tile: { width: 50, height: 50, borderWidth: 1, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, minWidth: 0, gap: 5 },
  title: { ...theme.typography.heading, fontSize: 19, color: theme.colors.text },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  detail: { ...theme.typography.secondary, flexShrink: 1, color: theme.colors.textMuted },
  trailing: { alignItems: 'center', gap: 5 },
});
