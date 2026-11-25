import { BlurView } from 'expo-blur';
import type { ComponentRef, ReactNode, RefObject } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { theme } from '@/constants/theme';

export const supportsAndroidGlass = Platform.OS === 'android' && Number(Platform.Version) >= 31;
export type GlassTarget = RefObject<ComponentRef<typeof View> | null>;

type GlassSurfaceProps = {
  children?: ReactNode;
  target?: GlassTarget | null;
  style?: StyleProp<ViewStyle>;
  intensity?: keyof typeof theme.glass.intensity;
  material?: 'primary' | 'secondary';
  radius?: number;
  active?: boolean;
  blurEnabled?: boolean;
  variant?: 'quiet' | 'floating' | 'modal';
  finish?: { tint: string; fallback: string };
};

export function GlassSurface({
  children,
  target,
  style,
  intensity = 'regular',
  material = 'primary',
  radius,
  active = false,
  variant = 'floating',
  finish,
  blurEnabled = variant === 'floating',
}: GlassSurfaceProps) {
  const corner = radius ?? (variant === 'floating' ? theme.glass.floatingRadius : theme.radius.lg);
  const blur = blurEnabled && (Platform.OS === 'ios' || (supportsAndroidGlass && target != null));
  const tint = material === 'primary' ? theme.glass.primaryTint : theme.glass.secondaryTint;
  const fallback = material === 'primary' ? theme.colors.surface : theme.colors.surfaceRaised;

  return (
    <View style={[styles.clip, { borderRadius: corner }, style]}>
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={StyleSheet.absoluteFill}
      >
        {blur && (
          <BlurView
            style={[StyleSheet.absoluteFill, { borderRadius: corner }]}
            tint="dark"
            intensity={theme.glass.intensity[intensity]}
            blurTarget={target ?? undefined}
            blurMethod={supportsAndroidGlass ? 'dimezisBlurViewSdk31Plus' : undefined}
          />
        )}
        <View
          style={[
            StyleSheet.absoluteFill,
            styles.finish,
            {
              borderRadius: corner,
              backgroundColor: blur ? finish?.tint ?? tint : finish?.fallback ?? fallback,
              borderColor: active ? theme.glass.activeBorder : theme.glass.border,
            },
          ]}
        />
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  finish: { borderWidth: theme.border.width },
});
