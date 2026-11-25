import { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { theme } from '@/constants/theme';

import { GlassSurface } from './GlassSurface';

export function GlassAction({ label, onPress, primary = false, disabled = false, selected }: {
  label: string;
  onPress?: () => void;
  primary?: boolean;
  disabled?: boolean;
  selected?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={({ pressed }) => [
        styles.action,
        focused && styles.focused,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      <GlassSurface variant="quiet" active={primary} style={styles.surface}>
        <Text style={[styles.label, primary && styles.primary]}>{label}</Text>
      </GlassSurface>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  action: { borderRadius: theme.radius.lg, borderWidth: 1, borderColor: 'transparent' },
  focused: { borderColor: theme.colors.focus },
  pressed: { opacity: 0.76 },
  disabled: { opacity: 0.58 },
  surface: {
    minHeight: theme.control.minTouchTarget,
    minWidth: theme.control.minTouchTarget,
    justifyContent: 'center',
    paddingHorizontal: theme.spacing.compact,
    paddingVertical: theme.spacing.sm,
  },
  label: { ...theme.typography.secondary, color: theme.colors.text, textAlign: 'center' },
  primary: { color: theme.colors.accent, fontWeight: '600' },
});
