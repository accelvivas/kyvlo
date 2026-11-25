import { Tabs } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View, type ColorValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GlassSurface, type GlassTarget } from '@/components/common/GlassSurface';
import { GlassTabContext } from '@/components/common/GlassTabScene';
import { TabIcon } from '@/components/common/TabIcon';
import { theme } from '@/constants/theme';

export default function TabsLayout() {
  const { bottom } = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const [target, setTarget] = useState<GlassTarget | null>(null);
  const registerTarget = useCallback((next: GlassTarget) => {
    setTarget(next);
    return () => setTarget((current) => current === next ? null : current);
  }, []);
  const labelHeight = Math.ceil(theme.typography.caption.fontSize * 1.5 * Math.max(1, fontScale));
  const barHeight = Math.max(
    theme.control.minTouchTarget,
    theme.icon.lg + theme.spacing.comfortable + labelHeight * (fontScale > 1.3 ? 2 : 1),
  );
  const bottomOffset = bottom + theme.spacing.sm;
  const bottomInset = barHeight + bottomOffset;
  const glassTab = useMemo(() => ({ bottomInset, registerTarget }), [bottomInset, registerTarget]);

  return (
    <GlassTabContext.Provider value={glassTab}>
      <Tabs
        screenOptions={({ route }) => ({
          headerShown: false,
          tabBarLabelPosition: 'below-icon',
          tabBarAllowFontScaling: true,
          tabBarActiveTintColor: theme.colors.accent,
          tabBarInactiveTintColor: theme.colors.textMuted,
          tabBarStyle: [styles.bar, { height: barHeight, bottom: bottomOffset }],
          tabBarBackground: () => <GlassSurface style={StyleSheet.absoluteFill} target={target}
            blurEnabled={route.name !== 'scan'} />,
          tabBarItemStyle: styles.item,
          tabBarLabel: ({ color, children }) => (
            <Text style={[styles.label, { color }]}>{children}</Text>
          ),
        })}
      >
        <Tabs.Screen name="index" options={{ title: 'My Cards', tabBarAccessibilityLabel: 'My Cards', tabBarIcon: renderIcon('cards') }} />
        <Tabs.Screen name="vault" options={{ title: 'QR Vault', tabBarAccessibilityLabel: 'QR Vault', tabBarIcon: renderIcon('vault') }} />
        <Tabs.Screen name="scan" options={{ title: 'Scan', tabBarAccessibilityLabel: 'Scan', tabBarIcon: renderIcon('scan') }} />
      </Tabs>
    </GlassTabContext.Provider>
  );
}

function renderIcon(name: 'cards' | 'vault' | 'scan') {
  return function GlassTabIcon({ color, focused }: { color: ColorValue; focused: boolean }) {
    return (
      <View style={[styles.icon, focused && styles.selectedIcon]}>
        <TabIcon name={name} color={color} />
      </View>
    );
  };
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: theme.spacing.md,
    right: theme.spacing.md,
    borderTopWidth: 0,
    paddingBottom: 0,
    paddingTop: theme.spacing.xs,
    elevation: 0,
  },
  item: { minHeight: theme.control.minTouchTarget, flex: 1 },
  icon: {
    width: theme.spacing.xxl,
    height: theme.icon.lg,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: theme.radius.md,
  },
  selectedIcon: {
    borderWidth: theme.border.width,
    borderColor: theme.glass.activeBorder,
    backgroundColor: theme.glass.secondaryTint,
  },
  label: { ...theme.typography.caption, textAlign: 'center', alignSelf: 'stretch', marginTop: theme.spacing.xs },
});
