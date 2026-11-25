import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Alert, AppState, Linking, Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GlassAction } from '@/components/common/GlassAction';
import { VectorQr } from '@/components/common/VectorQr';
import { theme } from '@/constants/theme';
import type { CardMode } from '@/types/models';
import { validateExternalUrl } from '@/utils/urlSecurity';

type Props = { value: string; mode: CardMode; name: string; onClose: () => void };

// This component is mounted only during a foreground reveal. Prompt 08 can attach its
// guarded brightness hook to this lifetime without owning card address or mode changes.
export function QRCardDisplay({ value, mode, name, onClose }: Props) {
  const [openFailed, setOpenFailed] = useState(false);
  const live = useRef(false);
  useEffect(() => {
    live.current = true;
    return () => { live.current = false; };
  }, []);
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
          <View style={styles.viewer} accessibilityViewIsModal>
            <Text accessibilityRole="header" style={styles.heading}>{name}</Text>
            <Text style={styles.description}>
              {mode === 'vcard' ? 'Scan with another phone to add this contact.' : 'Scan with another phone to open the selected link.'}
            </Text>
            <VectorQr value={value} label={mode === 'vcard' ? 'Contact QR code' : 'Direct link QR code'} />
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

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: theme.colors.background },
  scroll: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: theme.spacing.lg },
  viewer: { width: '100%', maxWidth: 420, alignItems: 'center', gap: theme.spacing.md },
  heading: { ...theme.typography.title, textAlign: 'center', color: theme.colors.text },
  description: { ...theme.typography.body, textAlign: 'center', color: theme.colors.textMuted },
});
