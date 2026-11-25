import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { theme } from '@/constants/theme';

export function DirectoryRow({ title, detail, initials, onPress }: {
  title: string; detail?: string; initials?: string; onPress: () => void;
}) {
  const [focused, setFocused] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={({ pressed }) => [styles.row, focused && styles.focused, pressed && styles.pressed]}
    >
      {initials && <View style={styles.avatar} accessible={false} importantForAccessibility="no-hide-descendants">
        <Text style={styles.initials}>{initials}</Text>
      </View>}
      <View style={styles.text}>
        <Text style={styles.title}>{title}</Text>
        {detail && <Text numberOfLines={initials ? 2 : undefined} style={styles.detail}>{detail}</Text>}
      </View>
      <Text accessible={false} importantForAccessibility="no" style={styles.chevron}>›</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: theme.control.minTouchTarget, flexDirection: 'row', alignItems: 'center',
    gap: theme.spacing.sm, padding: theme.spacing.compact,
    borderBottomWidth: theme.border.width, borderColor: theme.colors.border,
  },
  focused: { borderColor: theme.colors.focus, backgroundColor: theme.colors.surface },
  pressed: { backgroundColor: theme.colors.surfaceRaised },
  text: { flex: 1, gap: theme.spacing.xs },
  avatar: {
    minWidth: 40, minHeight: 40, alignItems: 'center', justifyContent: 'center',
    backgroundColor: theme.colors.surfaceRaised, borderRadius: theme.radius.lg, padding: theme.spacing.xs,
  },
  initials: { ...theme.typography.secondary, color: theme.colors.text },
  title: { ...theme.typography.body, color: theme.colors.text },
  detail: { ...theme.typography.secondary, color: theme.colors.textMuted },
  chevron: { ...theme.typography.heading, color: theme.colors.textMuted },
});
