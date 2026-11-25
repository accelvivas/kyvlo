import { Component, useMemo, useState, type ReactNode } from 'react';
import { PixelRatio, StyleSheet, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import { theme } from '@/constants/theme';
import { qrModules, qrPixelSize } from '@/utils/qrModules';

import { ScreenState } from './ScreenState';
import { QRBrightnessGuard } from './QRBrightnessGuard';

export function VectorQr({ value, label, boostBrightness = false }: { value: string; label: string; boostBrightness?: boolean }) {
  const [width, setWidth] = useState(0);
  return (
    <View style={styles.frame} onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
      {width > 0 && (
        <QRRenderBoundary>
          <QrSymbol value={value} label={label} width={width} boostBrightness={boostBrightness} />
        </QRRenderBoundary>
      )}
    </View>
  );
}

function QrSymbol({ value, label, width, boostBrightness }: {
  value: string; label: string; width: number; boostBrightness: boolean;
}) {
  const { path, extent } = useMemo(() => qrModules(value, theme.qr.quietZoneModules), [value]);
  const size = qrPixelSize(width, PixelRatio.get(), extent);
  if (size === 0) return null;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label}
      style={[styles.symbol, { width: size, height: size }]}>
      <Svg width={size} height={size} viewBox={'0 0 ' + extent + ' ' + extent} aria-hidden>
        <Rect width={extent} height={extent} fill={theme.colors.qrSurface} />
        <Path d={path} fill={theme.colors.qrInk} />
      </Svg>
      {boostBrightness && <QRBrightnessGuard />}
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
  // Reserve the full stage before measuring the symbol. Native SVG measurement
  // must never decide where the next screen section starts.
  frame: { width: '100%', maxWidth: 348, aspectRatio: 1, flexShrink: 0, alignSelf: 'center',
    alignItems: 'center', justifyContent: 'center' },
  symbol: { backgroundColor: theme.colors.qrSurface },
});
