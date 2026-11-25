import { BlurTargetView } from 'expo-blur';
import { useFocusEffect } from 'expo-router';
import { createContext, useCallback, useRef, type ComponentRef, type ReactNode } from 'react';
import { StyleSheet, type View } from 'react-native';

import { supportsAndroidGlass, type GlassTarget } from './GlassSurface';

export const GlassTabContext = createContext<{
  bottomInset: number;
  registerTarget: (target: GlassTarget) => () => void;
} | null>(null);

export function GlassTabScene({
  children,
  registerTarget,
}: {
  children: ReactNode;
  registerTarget: (target: GlassTarget) => () => void;
}) {
  const target = useRef<ComponentRef<typeof View>>(null);
  useFocusEffect(useCallback(() => {
    if (supportsAndroidGlass) return registerTarget(target);
  }, [registerTarget]));

  if (!supportsAndroidGlass) return children;

  return <BlurTargetView ref={target} style={styles.scene}>{children}</BlurTargetView>;
}

const styles = StyleSheet.create({ scene: { flex: 1 } });
