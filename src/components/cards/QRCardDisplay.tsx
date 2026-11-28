import { useEffect, useRef, useState } from 'react';
import { AppState, StyleSheet, Text } from 'react-native';

import { QRPresentation } from '@/components/common/QRPresentation';
import { VectorQr } from '@/components/common/VectorQr';
import { SafeLinkModal } from '@/components/scan/SafeLinkModal';
import { theme } from '@/constants/theme';
import type { CardMode, CardPrimaryLink } from '@/types/models';
import { scanProfilePlatform } from '@/utils/scanDestination';
import { validateExternalUrl } from '@/utils/urlSecurity';
import { CardAction } from './CardVisuals';

type Props = { value: string; mode: CardMode; name: string; platform?: CardPrimaryLink; onClose: () => void };

export function QRCardDisplay({ value, mode, name, platform, onClose }: Props) {
  const [reviewedHref, setReviewedHref] = useState<string>();
  const reviewRef = useRef<string | undefined>(undefined);
  const live = useRef(false);
  useEffect(() => {
    live.current = true;
    return () => { live.current = false; };
  }, []);
  const result = mode === 'primary_link' ? validateExternalUrl(value) : undefined;
  const destination = result?.status === 'VALID' && (result.value.scheme === 'https' || result.value.scheme === 'http') ? result.value : undefined;
  const identified = destination ? scanProfilePlatform(destination) : undefined;
  const review = destination && destination.href === reviewedHref ? destination : undefined;

  function closeReview() {
    reviewRef.current = undefined;
    setReviewedHref(undefined);
  }

  return (
    <QRPresentation title={name || (mode === 'vcard' ? 'Contact card' : 'Profile link')}
      brand={identified === platform ? identified : undefined} brandPlacement="profile"
      eyebrow={mode === 'vcard' ? 'CONTACT CARD · VCARD' : 'PROFILE · DIRECT LINK'} onClose={review ? closeReview : onClose}
      modalContent={review && <SafeLinkModal embedded destination={review} onClose={closeReview}
        isCurrent={() => live.current && AppState.currentState === 'active' && reviewRef.current === review.href} />}
      detail={mode === 'vcard' ? 'Scan with another phone to add this contact.' : 'Scan with another phone to open this profile.'}
      actions={<>
        {destination && (
          <>
            <Text style={styles.destination}>{destination.preview}</Text>
            <CardAction label="Review link" icon="link" onPress={() => {
              reviewRef.current = destination.href;
              setReviewedHref(destination.href);
            }} />
          </>
        )}
      </>}>
      <VectorQr value={value} label={mode === 'vcard' ? 'Contact QR code' : 'Direct link QR code'} boostBrightness />
    </QRPresentation>
  );
}

const styles = StyleSheet.create({
  destination: { ...theme.typography.heading, textAlign: 'center', color: theme.colors.text, padding: theme.spacing.xs },
});
