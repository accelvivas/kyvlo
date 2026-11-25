import { Component, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';

import { theme } from '@/constants/theme';

import { ScreenState } from './ScreenState';
import { QRBrightnessGuard } from './QRBrightnessGuard';

export function VectorQr({ value, label, boostBrightness = false }: { value: string; label: string; boostBrightness?: boolean }) {
  const [width, setWidth] = useState(0);
  const size = Math.min(320, Math.floor(width));
  // QR version 1 has 21 modules. This ratio reserves at least four modules at any density.
  const quietZone = Math.ceil(size * theme.qr.quietZoneModules / 21);

  return (
    <View style={styles.frame} onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
      {size > 0 && (
        <QRRenderBoundary>
          <View accessible accessibilityRole="image" accessibilityLabel={label} style={styles.symbol}>
            <QRCode value={value} size={size} quietZone={quietZone} ecl="M"
              color={theme.colors.qrInk} backgroundColor={theme.colors.qrSurface} />
          </View>
          {boostBrightness && <QRBrightnessGuard />}
        </QRRenderBoundary>
      )}
    </View>
  );
}

class QRRenderBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? (
      <ScreenState kind="error" title="QR unavailable" detail="Try shorter content or a supported image." />
    ) : this.props.children;
  }
}

const styles = StyleSheet.create({
  frame: { width: '100%', maxWidth: 320, alignSelf: 'center', alignItems: 'center' },
  symbol: { backgroundColor: theme.colors.qrSurface },
});
