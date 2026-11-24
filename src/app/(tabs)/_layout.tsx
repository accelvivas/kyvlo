import { Tabs } from 'expo-router';
import { StyleSheet, Text, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TabIcon } from '@/components/common/TabIcon';
import { theme } from '@/constants/theme';

export default function TabsLayout() {
  const { bottom } = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  const labelHeight = Math.ceil(theme.typography.caption.fontSize * 1.5 * Math.max(1, fontScale));
  const barHeight = Math.max(
    theme.control.minTouchTarget,
    theme.icon.lg + theme.spacing.comfortable + labelHeight * (fontScale > 1.3 ? 2 : 1),
  );

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarLabelPosition: 'below-icon',
        tabBarAllowFontScaling: true,
        tabBarActiveTintColor: theme.colors.accent,
        tabBarInactiveTintColor: theme.colors.textMuted,
        tabBarStyle: [styles.bar, { height: barHeight + bottom }],
        tabBarItemStyle: styles.item,
        tabBarLabel: ({ color, children }) => (
          <Text style={[styles.label, { color }]}>{children}</Text>
        ),
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'My Cards', tabBarIcon: ({ color }) => <TabIcon name="cards" color={color} /> }} />
      <Tabs.Screen name="vault" options={{ title: 'QR Vault', tabBarIcon: ({ color }) => <TabIcon name="vault" color={color} /> }} />
      <Tabs.Screen name="scan" options={{ title: 'Scan', tabBarIcon: ({ color }) => <TabIcon name="scan" color={color} /> }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: theme.colors.surface,
    borderTopColor: theme.colors.border,
    borderTopWidth: theme.border.width,
    elevation: 0,
  },
  item: { minHeight: theme.control.minTouchTarget, flex: 1 },
  label: { ...theme.typography.caption, textAlign: 'center', alignSelf: 'stretch', marginTop: theme.spacing.xs },
});
