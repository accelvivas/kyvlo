import { useRef, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';

import { GlassAction } from '@/components/common/GlassAction';
import { theme } from '@/constants/theme';
import { openConfirmedScanLink } from '@/utils/scanSession';
import type { LinkDestination } from '@/utils/urlSecurity';

import { ScanReviewSheet } from './ScanReviewSheet';

export function SafeLinkModal({ destination, isCurrent, onClose, onScanAgain }: {
  destination: LinkDestination; isCurrent: () => boolean; onClose: () => void; onScanAgain?: () => void;
}) {
  const [opening, setOpening] = useState(false);
  const [notice, setNotice] = useState<string>();
  const pending = useRef(false);
  const web = destination.scheme === 'http' || destination.scheme === 'https';

  async function confirm() {
    if (pending.current) return;
    pending.current = true;
    setOpening(true);
    const result = await openConfirmedScanLink(destination, true, isCurrent, (href) => Linking.openURL(href));
    pending.current = false;
    if (!isCurrent()) return;
    setOpening(false);
    if (result === 'opened') onClose();
    else setNotice(result === 'blocked' ? 'This destination could not be verified.' : 'The device couldn’t open this destination.');
  }

  return (
    <ScanReviewSheet title="Review destination" onClose={onClose} onScanAgain={onScanAgain}>
      <Text style={styles.label}>{destination.scheme.toUpperCase()} · {web ? 'Host' : 'Recipient'}</Text>
      <Text style={styles.destination}>{destination.preview}</Text>
      {web && <Text style={styles.detail}>{destination.href}</Text>}
      {destination.scheme === 'http' && <Text style={styles.detail}>This connection is unencrypted.</Text>}
      {web && destination.idn && <Text style={styles.detail}>This international domain is shown in its ASCII form.</Text>}
      <Text style={styles.detail}>Open this destination only if you recognize it.</Text>
      {notice && <Text accessibilityLiveRegion="polite" style={styles.error}>{notice}</Text>}
      <View style={styles.action}>
        <GlassAction label={opening ? 'Opening…' : 'Open link'} disabled={opening} primary onPress={() => { void confirm(); }} />
      </View>
    </ScanReviewSheet>
  );
}

const styles = StyleSheet.create({
  label: { ...theme.typography.caption, color: theme.colors.textMuted },
  destination: { ...theme.typography.heading, color: theme.colors.text },
  detail: { ...theme.typography.body, color: theme.colors.textMuted },
  error: { ...theme.typography.body, color: theme.colors.error },
  action: { alignItems: 'flex-start' },
});
