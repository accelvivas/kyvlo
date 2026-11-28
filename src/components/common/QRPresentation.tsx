import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { getBrandAsset, type BrandId, type BrandPlacement } from '@/constants/brandAssets';
import { theme } from '@/constants/theme';
import { CardAction } from '@/components/cards/CardVisuals';

import { BrandLogo } from './BrandLogo';
import { GlassSurface } from './GlassSurface';

const lockPath = 'M7 10V7a5 5 0 0 1 10 0v3M4 10h16v11H4zM12 14v3';
const controlsFinish = { tint: theme.cardDeck.frost, fallback: theme.colors.surface };

export function QRHeading({ eyebrow, title, detail, protectedTone = false }: {
  eyebrow: string; title: string; detail?: string; protectedTone?: boolean;
}) {
  return <View style={styles.heading}>
    <Text style={[styles.eyebrow, protectedTone && styles.protected]}>{eyebrow}</Text>
    <Text accessibilityRole="header" style={styles.title}>{title}</Text>
    {detail && <Text style={styles.detail}>{detail}</Text>}
  </View>;
}

export function QRBadge({ locked = false }: { locked?: boolean }) {
  return <View style={[styles.badge, locked && styles.lockBadge]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Svg width={26} height={26} viewBox="0 0 24 24" aria-hidden>
      <Path d={locked ? lockPath : 'M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15h3m3 0v3m-6 0v3h3m3 0h.01'}
        fill="none" stroke={locked ? theme.cardDeck.protectedInk : theme.colors.focus} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  </View>;
}

export function QRPresentation({ title, eyebrow, detail, children, actions, onClose, closeLabel = 'Close QR', protectedTone, embedded,
  brand, brandPlacement = 'destination', modalContent }: {
  title: string; eyebrow: string; detail?: string; children: ReactNode; actions?: ReactNode; onClose: () => void;
  closeLabel?: string; protectedTone?: boolean; embedded?: boolean; brand?: BrandId; brandPlacement?: BrandPlacement; modalContent?: ReactNode;
}) {
  const logo = protectedTone ? undefined : getBrandAsset(brand, brandPlacement);
  const content = <>
    <StatusBar style="light" />
    <SafeAreaView style={styles.page} edges={embedded ? ['bottom', 'left', 'right'] : undefined} accessibilityViewIsModal={!embedded}>
      <View pointerEvents="none" style={styles.ambient} />
      <ScrollView style={styles.viewport} contentContainerStyle={styles.scroll}>
        <View style={styles.content}>
          <View style={styles.header}>
            {logo ? <BrandLogo brand={brand} placement={brandPlacement} size="medium" fallback="qr" /> : <QRBadge locked={protectedTone} />}
            <QRHeading eyebrow={logo ? eyebrow + ' · ' + logo.label : eyebrow} title={title} detail={detail} protectedTone={protectedTone} />
          </View>
          <View style={styles.stage}>{children}</View>
          <GlassSurface variant="quiet" radius={20} blurEnabled={!protectedTone} intensity="soft"
            finish={controlsFinish} style={styles.actions}>
            {actions}
            <CardAction label={closeLabel} onPress={onClose} />
          </GlassSurface>
        </View>
      </ScrollView>
    </SafeAreaView>
  </>;
  return embedded ? content :
    <Modal visible animationType="none" presentationStyle="fullScreen" onRequestClose={onClose}>{modalContent ?? content}</Modal>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: theme.colors.background, overflow: 'hidden' },
  ambient: { position: 'absolute', top: -305, alignSelf: 'center', width: 560, height: 420, borderRadius: 280,
    backgroundColor: theme.cardDeck.ambient, borderColor: theme.cardDeck.arc, borderWidth: 1 },
  viewport: { flex: 1 },
  scroll: { flexGrow: 1, paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.lg },
  content: { width: '100%', maxWidth: 420, alignSelf: 'center', marginVertical: 'auto', gap: theme.spacing.lg },
  header: { gap: theme.spacing.compact, alignItems: 'center' },
  heading: { alignItems: 'center', gap: theme.spacing.xs },
  eyebrow: { ...theme.typography.caption, color: theme.colors.focus, fontWeight: '700', letterSpacing: 1 },
  protected: { color: theme.cardDeck.protectedInk },
  title: { ...theme.typography.largeTitle, color: theme.colors.text, textAlign: 'center' },
  detail: { ...theme.typography.body, color: theme.colors.textMuted, textAlign: 'center', maxWidth: 360 },
  badge: { width: 50, height: 50, borderRadius: 16, alignItems: 'center', justifyContent: 'center',
    borderColor: theme.glass.activeBorder, borderWidth: 1, backgroundColor: theme.cardDeck.control },
  lockBadge: { borderColor: theme.cardDeck.protectedStroke, backgroundColor: theme.cardDeck.protectedSurface },
  stage: { width: '100%', flexShrink: 0, alignItems: 'center' },
  actions: { gap: theme.spacing.sm, padding: theme.spacing.compact },
});
