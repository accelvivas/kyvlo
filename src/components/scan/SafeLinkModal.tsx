import { openURL } from 'expo-linking';
import { useRef, useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { CardAction } from '@/components/cards/CardVisuals';
import { theme } from '@/constants/theme';
import { openConfirmedScanLink, scanLinkReview } from '@/utils/scanSession';
import { describeScanDestination, scanProfilePlatform } from '@/utils/scanDestination';
import type { LinkDestination } from '@/utils/urlSecurity';

import { ScanReviewSheet } from './ScanReviewSheet';

export function SafeLinkModal({ destination, isCurrent, onClose, onScanAgain, scanActions, busy, embedded }: {
  destination: LinkDestination; isCurrent: () => boolean; onClose: () => void; onScanAgain?: () => void;
  scanActions?: ReactNode; busy?: boolean; embedded?: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  const [opening, setOpening] = useState(false);
  const [notice, setNotice] = useState<string>();
  const pending = useRef(false);
  const web = destination.scheme === 'http' || destination.scheme === 'https';
  const linkReview = scanLinkReview(destination);
  const description = describeScanDestination(destination);
  const label = destination.scheme === 'mailto' ? 'Open email app' : destination.scheme === 'tel' ? 'Open phone app' : 'Open Link';

  async function confirm() {
    if (pending.current || busy || !isCurrent()) return;
    if (onScanAgain && !confirming) { setConfirming(true); return; }
    pending.current = true;
    setOpening(true);
    const result = await openConfirmedScanLink(destination, true, isCurrent, openURL);
    pending.current = false;
    if (!isCurrent()) return;
    setOpening(false);
    if (result === 'opened') onClose();
    else setNotice(result === 'blocked' ? 'This destination could not be verified.' : 'The device couldn’t open this destination.');
  }

  return (
    <ScanReviewSheet title={onScanAgain && !confirming ? description.title : 'Review destination'} onClose={onClose} embedded={embedded}
      brand={onScanAgain && !confirming ? scanProfilePlatform(destination) : undefined}
      onScanAgain={onScanAgain} busy={opening || busy} icon={description.kind === 'payment' ? 'payment' : description.kind === 'contact' ? 'contact' : 'link'}>
      <View style={styles.address}>
        <Text style={styles.label}>{destination.scheme.toUpperCase()} · {web ? 'Host' : 'Recipient'}</Text>
        <Text style={styles.destination}>{destination.preview}</Text>
        {web && <Text selectable={linkReview.clipboardAllowed} style={styles.detail}>{linkReview.address}</Text>}
        {linkReview.hasHiddenParameters && <Text style={styles.detail}>Link parameters are hidden because they may contain private information. Opening hands the full link to your browser or another app.</Text>}
      </View>
      {destination.scheme === 'http' && <Text style={styles.detail}>This connection is unencrypted.</Text>}
      {web && destination.idn && <Text style={styles.detail}>This international domain is shown in its ASCII form.</Text>}
      {(!onScanAgain || confirming) && <Text style={styles.detail}>Open this destination only if you recognize it.</Text>}
      {notice && <Text accessibilityLiveRegion="polite" style={styles.error}>{notice}</Text>}
      <View style={styles.action}>
        <CardAction label={opening ? 'Opening…' : confirming ? 'Confirm and open' : label}
          disabled={opening || busy} appearance="primary" icon="external" onPress={() => { void confirm(); }} />
        {confirming && <CardAction label="Back to result" disabled={opening}
          onPress={() => { setConfirming(false); setNotice(undefined); }} />}
      </View>
      {!confirming && scanActions}
    </ScanReviewSheet>
  );
}

const styles = StyleSheet.create({
  label: { ...theme.typography.caption, color: theme.colors.textMuted },
  address: { gap: theme.spacing.xs, padding: theme.spacing.compact, borderRadius: 14,
    borderWidth: 1, borderColor: theme.glass.border, backgroundColor: theme.colors.surfaceRaised },
  destination: { ...theme.typography.heading, color: theme.colors.text },
  detail: { ...theme.typography.body, color: theme.colors.textMuted },
  error: { ...theme.typography.body, color: theme.colors.error },
  action: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm },
});
