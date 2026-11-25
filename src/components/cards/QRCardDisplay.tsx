import { StatusBar } from 'expo-status-bar';
import { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, AppState, Linking, Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GlassAction } from '@/components/common/GlassAction';
import { ScreenState } from '@/components/common/ScreenState';
import { theme } from '@/constants/theme';
import type { CardMode } from '@/types/models';
import { validateExternalUrl } from '@/utils/urlSecurity';

type Props = { value: string; mode: CardMode; name: string; onClose: () => void };

// This component is mounted only during a foreground reveal. Prompt 08 can attach its
// guarded brightness hook to this lifetime without owning card address or mode changes.
export function QRCardDisplay({ value, mode, name, onClose }: Props) {
  const [width, setWidth] = useState(0);
  const [openFailed, setOpenFailed] = useState(false);
  const live = useRef(false);
  useEffect(() => {
    live.current = true;
    return () => { live.current = false; };
  }, []);
  const size = Math.min(320, Math.floor(width));
  // Version 1 has 21 modules. Reserving that ratio covers four modules at every density.
  const quietZone = Math.ceil(size * theme.qr.quietZoneModules / 21);
  const destination = mode === 'primary_link' ? validateExternalUrl(value) : null;

  function confirmOpen() {
    const checked = validateExternalUrl(value);
    if (mode !== 'primary_link' || checked.status !== 'VALID' ||
        (checked.value.scheme !== 'http' && checked.value.scheme !== 'https')) return;
    const { preview, scheme, idn } = checked.value;
    Alert.alert('Open this link?', [
      preview,
      scheme === 'http' ? 'This connection is not encrypted.' : '',
      idn ? 'This is an international domain shown in its ASCII form.' : '',
    ].filter(Boolean).join('\n'), [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Open link', onPress: () => {
        if (!live.current || AppState.currentState !== 'active') return;
        const again = validateExternalUrl(value);
        if (again.status === 'VALID' && (again.value.scheme === 'http' || again.value.scheme === 'https')) {
          void Linking.openURL(again.value.href).catch(() => { if (live.current) setOpenFailed(true); });
        }
      } },
    ]);
  }

  return (
    <Modal visible animationType="none" presentationStyle="fullScreen" onRequestClose={onClose}>
      <StatusBar style="light" />
      <SafeAreaView style={styles.page}>
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.viewer} accessibilityViewIsModal
            onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}>
            <Text accessibilityRole="header" style={styles.heading}>{name}</Text>
            <Text style={styles.description}>
              {mode === 'vcard' ? 'Scan with another phone to add this contact.' : 'Scan with another phone to open the selected link.'}
            </Text>
            {size > 0 && (
              <QRRenderBoundary>
                <View accessible accessibilityRole="image" accessibilityLabel={mode === 'vcard' ? 'Contact QR code' : 'Direct link QR code'}
                  style={styles.code}>
                  <QRCode value={value} size={size} quietZone={quietZone} ecl="M"
                    color={theme.colors.qrInk} backgroundColor={theme.colors.qrSurface} />
                </View>
              </QRRenderBoundary>
            )}
            {destination?.status === 'VALID' && (
              <>
                <Text style={styles.description}>{destination.value.preview}</Text>
                <GlassAction label="Review link" onPress={confirmOpen} />
              </>
            )}
            {openFailed && <Text accessibilityLiveRegion="polite" style={styles.description}>The device couldn’t open this link.</Text>}
            <GlassAction label="Close QR" primary onPress={onClose} />
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

class QRRenderBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    return this.state.failed ? (
      <ScreenState kind="error" title="QR unavailable" detail="Close the viewer and simplify the card or link." />
    ) : this.props.children;
  }
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: theme.colors.background },
  scroll: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: theme.spacing.lg },
  viewer: { width: '100%', maxWidth: 420, alignItems: 'center', gap: theme.spacing.md },
  heading: { ...theme.typography.title, textAlign: 'center', color: theme.colors.text },
  description: { ...theme.typography.body, textAlign: 'center', color: theme.colors.textMuted },
  code: { backgroundColor: theme.colors.qrSurface },
});
