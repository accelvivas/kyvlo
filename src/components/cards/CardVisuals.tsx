import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, RadialGradient, Rect, Stop, Ellipse } from 'react-native-svg';

import { theme } from '@/constants/theme';

const paths = {
  professional: 'M8 6V4h8v2M3 10h18M5 6h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z',
  social: 'M15 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM6 20v-2a6 6 0 0 1 12 0v2M3 18v-2a5 5 0 0 1 3-4m15 6v-2a5 5 0 0 0-3-4',
  gaming: 'M8 8h8c3 0 4 2 5 7 .4 2-1 3-2 3l-4-3H9l-4 3c-1 0-2.4-1-2-3 1-5 2-7 5-7ZM8 10v4m-2-2h4m6-1h.01m2 2h.01',
  edit: 'm4 16-1 5 5-1L20 8a2 2 0 0 0-4-4ZM14 6l4 4',
  contacts: 'M14 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM3 21v-2a7 7 0 0 1 12-5m4 0v8m-4-4h8',
  link: 'M10 13a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-2 2m2 6a4 4 0 0 0-6 0l-4 4a4 4 0 0 0 6 6l2-2',
  vcard: 'M3 5h18v14H3zM8 10a2 2 0 1 0 .01 0M5 16a3 3 0 0 1 6 0m3-6h4m-4 4h4',
  qr: 'M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15h3m3 0v3m-6 0v3h3m3 0h.01',
  external: 'M14 4h6v6m0-6-9 9m7-1v8H4V6h8',
  right: 'm10 6 6 6-6 6',
  down: 'm6 9 6 6 6-6',
  swipe: 'm8 8 4-4 4 4m-8 8 4 4 4-4',
  wifi: 'M2 8a16 16 0 0 1 20 0M5 12a11 11 0 0 1 14 0m-11 4a6 6 0 0 1 8 0m-4 4h.01',
  gallery: 'M3 4h18v16H3zM3 16l5-5 4 4 3-3 6 6M16 8h.01',
  torch: 'm13 2-9 12h7l-1 8 10-12h-7l1-8Z',
  close: 'm6 6 12 12M18 6 6 18',
  plus: 'M12 5v14M5 12h14',
  search: 'M15 15l5 5M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z',
  grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  payment: 'M4 6h16v13H4zM4 10h16m-12 5h4M8 6V4h8v2',
  loyalty: 'm12 3 2.7 5.7 6.3.8-4.6 4.4 1.1 6.1L12 17l-5.5 3 1.1-6.1L3 9.5l6.3-.8Z',
  more: 'M5 12h.01m7 0h.01m7 0h.01',
  lock: 'M7 10V7a5 5 0 0 1 10 0v3M5 10h14v11H5zM12 14v3',
  pin: 'M8 3h8l-1 7 3 3v2H6v-2l3-3zm4 12v6',
};
export type CardIconName = keyof typeof paths;

export function CardIcon({ name, size = 22, color = theme.colors.text }: { name: CardIconName; size?: number; color?: string }) {
  return <Svg aria-hidden width={size} height={size} viewBox="0 0 24 24">
    <Path d={paths[name]} stroke={color} strokeWidth={1.65} fill="none" strokeLinecap="round" strokeLinejoin="round" />
  </Svg>;
}

export function CardAction({ label, icon, onPress, appearance = 'glass', disabled, selected, compact, style, trailing }: {
  label: string; icon?: CardIconName; onPress: () => void; appearance?: 'glass' | 'primary' | 'segment';
  disabled?: boolean; selected?: boolean; compact?: boolean; style?: StyleProp<ViewStyle>; trailing?: ReactNode;
}) {
  const primary = appearance === 'primary';
  const [focused, setFocused] = useState(false);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled, selected }}
      onPress={onPress} disabled={disabled} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      style={({ pressed }) => [styles.action, compact && styles.compact, appearance === 'segment' && styles.segment,
        primary && styles.primary, selected && styles.selected, focused && styles.focus, disabled && styles.disabled, pressed && styles.pressed, style]}>
      {(primary || selected) && <Animated.View pointerEvents="none" style={StyleSheet.absoluteFill}
        entering={selected ? FadeIn.duration(160).reduceMotion(ReduceMotion.System) : undefined}>
        <Svg width="100%" height="100%">
          <Defs><LinearGradient id="action" x1="0" y1="0" x2="1" y2="1">
            <Stop offset={0} stopColor={theme.cardDeck.actionHighlight} /><Stop offset={0.45} stopColor={theme.cardDeck.actionBlue} />
            <Stop offset="1" stopColor={theme.cardDeck.actionShade} />
          </LinearGradient></Defs>
          <Rect width="100%" height="100%" fill="url(#action)" opacity={primary ? 1 : 0.68} />
        </Svg>
      </Animated.View>}
      {icon && <View pointerEvents="none" style={styles.foreground}><CardIcon name={icon} size={primary ? 24 : 20} /></View>}
      {!compact && <Text style={[styles.label, primary && styles.primaryLabel]}>{label}</Text>}
      {trailing && <View pointerEvents="none" style={styles.foreground}>{trailing}</View>}
    </Pressable>
  );
}

export function DeckAtmosphere() {
  return <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, styles.atmosphere]}>
    <Svg width="100%" height="100%" viewBox="0 0 400 860" preserveAspectRatio="xMidYMin slice">
      <Defs>
        <RadialGradient id="ambient">
          <Stop offset={0} stopColor={theme.colors.accent} stopOpacity={0.34} />
          <Stop offset={0.52} stopColor={theme.cardDeck.actionShade} stopOpacity={0.22} />
          <Stop offset="1" stopColor={theme.cardDeck.actionShade} stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Ellipse cx="90" cy="-62" rx="255" ry="192" fill="url(#ambient)" stroke={theme.cardDeck.arc} strokeWidth=".8" />
      <Ellipse cx="420" cy="443" rx="175" ry="356" fill="url(#ambient)" stroke={theme.cardDeck.arc} strokeWidth=".8" />
      <Ellipse cx="-28" cy="575" rx="220" ry="160" fill="url(#ambient)" />
    </Svg>
  </View>;
}

const styles = StyleSheet.create({
  atmosphere: { backgroundColor: theme.colors.background },
  action: { minHeight: 48, paddingVertical: 9, paddingHorizontal: 12, borderRadius: 15, overflow: 'hidden',
    borderWidth: 1, borderColor: theme.glass.border, backgroundColor: theme.cardDeck.control,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  compact: { width: 46, minHeight: 46, paddingHorizontal: 0 },
  segment: { backgroundColor: 'transparent', borderColor: 'transparent', borderRadius: 24, flex: 1, paddingHorizontal: 5 },
  primary: { minHeight: 54, backgroundColor: theme.cardDeck.actionBlue, borderColor: theme.colors.focus },
  selected: { backgroundColor: theme.cardDeck.actionShade, borderColor: theme.glass.activeBorder },
  focus: { borderColor: theme.colors.focus },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.78 },
  foreground: { zIndex: 1 },
  label: { ...theme.typography.body, fontWeight: '600', color: theme.colors.text, textAlign: 'center', flexShrink: 1, zIndex: 1 },
  primaryLabel: { ...theme.typography.heading, fontWeight: '700' },
});
