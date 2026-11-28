import { useRef, type ComponentRef, type ReactNode } from 'react';
import { AccessibilityInfo, KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import Animated, { FadeInDown, ReduceMotion } from 'react-native-reanimated';

import { CardAction } from '@/components/cards/CardVisuals';
import { BrandLogo } from '@/components/common/BrandLogo';
import { GlassSurface } from '@/components/common/GlassSurface';
import { getBrandAsset, type BrandId } from '@/constants/brandAssets';
import { theme } from '@/constants/theme';

const icons = {
  link: 'M10 13a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-2 2m3 5a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l2-2',
  payment: 'M3 5h18v14H3zM3 10h18m-14 5h4',
  wifi: 'M2 8a16 16 0 0 1 20 0M5 12a11 11 0 0 1 14 0m-11 4a6 6 0 0 1 8 0m-4 4h.01',
  contact: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a8 8 0 0 1 16 0v2',
  text: 'M5 3h14v18H5zM8 8h8m-8 4h8m-8 4h5',
};
const enter = FadeInDown.duration(190).reduceMotion(ReduceMotion.System);
const sheetFinish = { tint: theme.cardDeck.frost, fallback: theme.colors.surface };

export function ScanReviewSheet({ title, icon, brand, children, onClose, onScanAgain, busy = false, embedded = false }: {
  title: string; icon?: keyof typeof icons; brand?: BrandId; children: ReactNode;
  onClose: () => void; onScanAgain?: () => void; busy?: boolean; embedded?: boolean;
}) {
  const heading = useRef<ComponentRef<typeof Text>>(null);
  function focusHeading() {
    const node = heading.current;
    if (node && Platform.OS !== 'web') AccessibilityInfo.sendAccessibilityEvent(node, 'focus');
  }

  const content = (
      <SafeAreaView style={[styles.page, embedded && styles.embedded]} accessibilityViewIsModal>
        <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Animated.View entering={enter} style={styles.container}>
            <GlassSurface variant="modal" radius={26} blurEnabled intensity="soft" finish={sheetFinish} style={styles.sheet}>
              <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={styles.scroll}>
                <View style={styles.content}>
                  <View style={styles.header}>
                    <View style={styles.heading}>
                      {getBrandAsset(brand, 'destination') ? <BrandLogo brand={brand} size="medium" /> : icon &&
                      <View importantForAccessibility="no-hide-descendants" style={styles.icon}>
                        <Svg width={24} height={24} viewBox="0 0 24 24" aria-hidden>
                          <Path d={icons[icon]} fill="none" stroke={theme.colors.focus} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" />
                        </Svg>
                      </View>}
                      <Text ref={heading} accessible accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.title}>{title}</Text>
                    </View>
                    {onScanAgain && <CardAction label="Close scan result" icon="close" compact disabled={busy} onPress={onClose} />}
                  </View>
                  {children}
                </View>
              </ScrollView>
              <View style={styles.actions}>
                {onScanAgain ? <CardAction label="Scan Again" icon="qr" disabled={busy} onPress={onScanAgain} style={styles.action} /> :
                  <CardAction label="Cancel" disabled={busy} onPress={onClose} style={styles.action} />}
              </View>
            </GlassSurface>
          </Animated.View>
        </KeyboardAvoidingView>
      </SafeAreaView>
  );
  return embedded ? content : (
    <Modal visible transparent animationType="none" presentationStyle="overFullScreen" onShow={focusHeading}
      onRequestClose={() => { if (!busy) onClose(); }}>{content}</Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: 'rgba(6,9,16,0.84)' },
  embedded: { backgroundColor: theme.colors.background },
  fill: { flex: 1, justifyContent: 'flex-end', paddingHorizontal: theme.spacing.sm, paddingBottom: theme.spacing.sm },
  container: { maxHeight: '94%', width: '100%', maxWidth: 560, alignSelf: 'center', flexShrink: 1 },
  sheet: { flexShrink: 1 },
  scroll: { padding: theme.spacing.comfortable },
  content: { gap: theme.spacing.compact },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: theme.spacing.sm },
  heading: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.compact },
  title: { ...theme.typography.title, color: theme.colors.text, flexShrink: 1 },
  icon: { padding: theme.spacing.sm, borderRadius: theme.radius.lg,
    backgroundColor: theme.glass.primaryTint, borderWidth: 1, borderColor: theme.glass.border },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm, padding: theme.spacing.compact,
    borderTopWidth: 1, borderTopColor: theme.glass.border },
  action: { flexGrow: 1 },
});
