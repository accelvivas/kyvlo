import { StyleSheet, View } from 'react-native';
import type { ColorValue } from 'react-native';

import { theme } from '@/constants/theme';

type TabIconName = 'cards' | 'vault' | 'scan';
const stroke = theme.icon.stroke;

export function TabIcon({ name, color }: { name: TabIconName; color: ColorValue }) {
  const tint = color ?? theme.colors.textMuted;
  const outline = { borderColor: tint };

  return (
    <View style={styles.canvas} accessible={false}>
      {name === 'cards' && (
        <View style={styles.briefcase}>
          <View style={[styles.handle, outline]} />
          <View style={[styles.caseBody, outline]}>
            <View style={[styles.caseSeam, { backgroundColor: tint }]} />
          </View>
        </View>
      )}
      {name === 'vault' && (
        <View style={styles.qrGrid}>
          <View style={[styles.qrCell, outline]} />
          <View style={[styles.qrCell, outline]} />
          <View style={[styles.qrCell, outline]} />
          <View style={[styles.qrCell, outline]} />
        </View>
      )}
      {name === 'scan' && (
        <View style={styles.scanFrame}>
          <View style={[styles.corner, styles.topLeft, outline]} />
          <View style={[styles.corner, styles.topRight, outline]} />
          <View style={[styles.corner, styles.bottomLeft, outline]} />
          <View style={[styles.corner, styles.bottomRight, outline]} />
          <View style={[styles.scanLine, { backgroundColor: tint }]} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  canvas: { width: theme.icon.lg, height: theme.icon.lg, alignItems: 'center', justifyContent: 'center' },
  briefcase: { alignItems: 'center' },
  handle: { width: 8, height: 4, borderWidth: stroke, borderBottomWidth: 0, borderTopLeftRadius: 2, borderTopRightRadius: 2 },
  caseBody: { width: 20, height: 14, borderWidth: stroke, borderRadius: 3 },
  caseSeam: { height: stroke, marginTop: theme.spacing.xs },
  qrGrid: { width: 18, height: 18, flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs },
  qrCell: { width: 7, height: 7, borderWidth: stroke, borderRadius: 1 },
  scanFrame: { width: 18, height: 18, alignItems: 'center', justifyContent: 'center' },
  scanLine: { width: 8, height: stroke },
  corner: { position: 'absolute', width: 7, height: 7 },
  topLeft: { top: 0, left: 0, borderTopWidth: stroke, borderLeftWidth: stroke, borderTopLeftRadius: 3 },
  topRight: { top: 0, right: 0, borderTopWidth: stroke, borderRightWidth: stroke, borderTopRightRadius: 3 },
  bottomLeft: { bottom: 0, left: 0, borderBottomWidth: stroke, borderLeftWidth: stroke, borderBottomLeftRadius: 3 },
  bottomRight: { bottom: 0, right: 0, borderBottomWidth: stroke, borderRightWidth: stroke, borderBottomRightRadius: 3 },
});
