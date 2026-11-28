import { useEffect, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, ReduceMotion, useAnimatedStyle, useReducedMotion,
  useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { theme } from '@/constants/theme';

export function ScannerGuides({ size, state }: { size: number; state: 'waiting' | 'active' | 'detected' }) {
  const initialPreference = useReducedMotion();
  const [reduceMotion, setReduceMotion] = useState(initialPreference);

  useEffect(() => {
    let live = true;
    let changed = false;
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (reduced) => {
      changed = true;
      setReduceMotion(reduced);
    });
    void AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (live && !changed) setReduceMotion(reduced);
    }).catch(() => {});
    return () => { live = false; subscription?.remove(); };
  }, []);

  const borderColor = state === 'detected' ? theme.camera.confirmed : state === 'active' ? theme.camera.beam : theme.camera.guide;
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.overlay}>
      <View style={[styles.corner, styles.topLeft, { borderColor }]} />
      <View style={[styles.corner, styles.topRight, { borderColor }]} />
      <View style={[styles.corner, styles.bottomLeft, { borderColor }]} />
      <View style={[styles.corner, styles.bottomRight, { borderColor }]} />
      {state === 'active' && !reduceMotion && <ScannerBeam travel={size * 0.54} />}
    </View>
  );
}

function ScannerBeam({ travel }: { travel: number }) {
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.set(withRepeat(withTiming(1, { duration: 1550, easing: Easing.inOut(Easing.sin) }), -1, true, undefined, ReduceMotion.System));
    return () => cancelAnimation(progress);
  }, [progress]);
  const position = useAnimatedStyle(() => ({ transform: [{ translateY: progress.get() * travel }] }));
  return (
    <Animated.View style={[styles.beam, position]}>
      <Svg width="100%" height={6}>
        <Defs>
          <LinearGradient id="scanBeam" x1="0%" x2="100%" y1="0%" y2="0%">
            <Stop offset={0} stopColor={theme.camera.beam} stopOpacity={0} />
            <Stop offset={0.22} stopColor={theme.camera.beam} stopOpacity={0.65} />
            <Stop offset={0.78} stopColor={theme.camera.beam} stopOpacity={0.65} />
            <Stop offset={1} stopColor={theme.camera.beam} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height={6} fill="url(#scanBeam)" opacity={0.16} />
        <Rect y={2} width="100%" height={2} fill="url(#scanBeam)" />
      </Svg>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: { position: 'absolute', left: '11%', right: '11%', top: '11%', bottom: '11%' },
  corner: { position: 'absolute', width: 26, height: 26 },
  topLeft: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3, borderTopLeftRadius: 12 },
  topRight: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3, borderTopRightRadius: 12 },
  bottomLeft: { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3, borderBottomLeftRadius: 12 },
  bottomRight: { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3, borderBottomRightRadius: 12 },
  beam: { position: 'absolute', top: '16%', left: '3%', right: '3%' },
});
