import { useEffect, useRef, useState } from 'react';
import { Alert, AppState, Linking, StyleSheet, Text } from 'react-native';

import { QRPresentation } from '@/components/common/QRPresentation';
import { VectorQr } from '@/components/common/VectorQr';
import { theme } from '@/constants/theme';
import type { CardMode, CardPrimaryLink } from '@/types/models';
import { scanProfilePlatform } from '@/utils/scanDestination';
import { validateExternalUrl } from '@/utils/urlSecurity';
import { CardAction } from './CardVisuals';

type Props = { value: string; mode: CardMode; name: string; platform?: CardPrimaryLink; onClose: () => void };

export function QRCardDisplay({ value, mode, name, platform, onClose }: Props) {
  const [openFailed, setOpenFailed] = useState(false);
  const live = useRef(false);
  useEffect(() => {
    live.current = true;
    return () => { live.current = false; };
  }, []);
  const destination = mode === 'primary_link' ? validateExternalUrl(value) : null;
  const identified = destination?.status === 'VALID' ? scanProfilePlatform(destination.value) : undefined;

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
    <QRPresentation title={name || (mode === 'vcard' ? 'Contact card' : 'Profile link')}
      brand={identified === platform ? identified : undefined} brandPlacement="profile"
      eyebrow={mode === 'vcard' ? 'CONTACT CARD · VCARD' : 'PROFILE · DIRECT LINK'} onClose={onClose}
      detail={mode === 'vcard' ? 'Scan with another phone to add this contact.' : 'Scan with another phone to open this profile.'}
      actions={<>
        {destination?.status === 'VALID' && (
          <>
            <Text style={styles.destination}>{destination.value.preview}</Text>
            <CardAction label="Review link" icon="link" onPress={confirmOpen} />
          </>
        )}
        {openFailed && <Text accessibilityLiveRegion="polite" style={styles.error}>The device couldn’t open this link.</Text>}
      </>}>
      <VectorQr value={value} label={mode === 'vcard' ? 'Contact QR code' : 'Direct link QR code'} boostBrightness />
    </QRPresentation>
  );
}

const styles = StyleSheet.create({
  destination: { ...theme.typography.heading, textAlign: 'center', color: theme.colors.text, padding: theme.spacing.xs },
  error: { ...theme.typography.secondary, textAlign: 'center', color: theme.colors.error },
});
