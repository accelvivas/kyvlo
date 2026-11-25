import { StyleSheet, View } from 'react-native';

import { Screen } from '@/components/common/Screen';
import { ScreenState } from '@/components/common/ScreenState';
import { theme } from '@/constants/theme';
import { useForegroundRoute } from '@/hooks/useForegroundRoute';

export default function ScanScreen() {
  const active = useForegroundRoute();
  return (
    <Screen variant="tab" title="Scan QR" captureForTabBlur={false}>
      {active && (
        <View style={styles.canvas}>
          <View accessible={false} importantForAccessibility="no" style={styles.frame} />
          <ScreenState kind="empty" title="Camera scanner unavailable"
            detail="Camera scanning will be available in a later phase." />
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  canvas: {
    backgroundColor: theme.camera.dark, borderRadius: theme.radius.lg,
    marginTop: theme.spacing.lg, padding: theme.spacing.lg, alignItems: 'center',
  },
  frame: {
    width: '100%', maxWidth: 220, aspectRatio: 1, borderWidth: theme.border.width,
    borderColor: theme.camera.guide, borderRadius: theme.radius.lg,
  },
});
