import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { theme } from '@/constants/theme';

export function DirectoryRow({ title, detail, onPress }: { title: string; detail?: string; onPress: () => void }) {
  const [focused, setFocused] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={({ pressed }) => [styles.row, focused && styles.focused, pressed && styles.pressed]}
    >
      <View style={styles.text}>
        <Text style={styles.title}>{title}</Text>
        {detail && <Text style={styles.detail}>{detail}</Text>}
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
  title: { ...theme.typography.body, color: theme.colors.text },
  detail: { ...theme.typography.secondary, color: theme.colors.textMuted },
  chevron: { ...theme.typography.heading, color: theme.colors.textMuted },
});
