import { StyleSheet, Text } from 'react-native';

import { theme } from '@/constants/theme';
import { useQRBrightness } from '@/hooks/useQRBrightness';

export function QRBrightnessGuard() {
  const failed = useQRBrightness();
  return failed ? <Text accessibilityLiveRegion="polite" style={styles.notice}>
    Automatic brightness is unavailable. You can adjust brightness on your device.
  </Text> : null;
}

const styles = StyleSheet.create({
  notice: { ...theme.typography.secondary, color: theme.colors.textMuted },
});
