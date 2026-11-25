import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { theme } from '@/constants/theme';

import { GlassAction } from './GlassAction';

type Props =
  | { kind: 'loading'; title: string; detail?: string }
  | { kind: 'empty' | 'error' | 'permission-denied'; title: string; detail: string; action?: { label: string; onPress: () => void } };

export function ScreenState(props: Props) {
  return (
    <View style={styles.state} accessibilityLiveRegion="polite" accessibilityState={{ busy: props.kind === 'loading' }}>
      {props.kind === 'loading' && <ActivityIndicator color={theme.colors.accent} />}
      <Text accessibilityRole="header" style={styles.title}>{props.title}</Text>
      {props.detail && <Text style={styles.detail}>{props.detail}</Text>}
      {props.kind !== 'loading' && props.action && (
        <GlassAction label={props.action.label} onPress={props.action.onPress} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  state: { gap: theme.spacing.sm, alignItems: 'flex-start', paddingVertical: theme.spacing.md },
  title: { ...theme.typography.heading, color: theme.colors.text },
  detail: { ...theme.typography.body, color: theme.colors.textMuted, maxWidth: 420 },
});
