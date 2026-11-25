import { setStringAsync } from 'expo-clipboard';
import { useSQLiteContext } from 'expo-sqlite';
import { useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { GlassAction } from '@/components/common/GlassAction';
import { ContactEditor } from '@/components/contacts/ContactEditor';
import { theme } from '@/constants/theme';
import { createContactsRepository } from '@/db/contactsRepo';
import { createMobileVaultRepository } from '@/db/mobileVault';
import { VaultError } from '@/db/vaultSecrets';
import { confirmCardSave } from '@/utils/cardHaptics';
import { contactFromVCard } from '@/utils/contactWallet';
import type { QrContent } from '@/utils/qrClassifier';
import type { ProtocolResult } from '@/utils/protocolResult';
import { scanDisplayText } from '@/utils/scanSession';
import { needsVaultProtection } from '@/utils/vaultPolicy';
import { serializeWifiQr } from '@/utils/wifiQr';

import { SafeLinkModal } from './SafeLinkModal';
import { ScanReviewSheet } from './ScanReviewSheet';

type ReviewProps = {
  result: ProtocolResult<QrContent>;
  isCurrent: () => boolean;
  onClose: () => void;
  onScanAgain: () => void;
};

export function ScanResult({ result, isCurrent, onClose, onScanAgain }: ReviewProps) {
  if (result.status !== 'VALID') return (
    <ScanReviewSheet title="Code can’t be used" onClose={onClose} onScanAgain={onScanAgain}>
      <Text accessibilityLiveRegion="polite" style={styles.detail}>{result.message}</Text>
    </ScanReviewSheet>
  );
  const { value } = result;
  if (value.kind === 'URL') {
    return <SafeLinkModal destination={value.destination} isCurrent={isCurrent} onClose={onClose} onScanAgain={onScanAgain} />;
  }
  if (value.kind === 'VCARD') {
    return <ScannedContactReview value={value} isCurrent={isCurrent} onClose={onClose} onScanAgain={onScanAgain} />;
  }
  return <VaultableReview value={value} isCurrent={isCurrent} onClose={onClose} onScanAgain={onScanAgain} />;
}

function ScannedContactReview({ value, isCurrent, onClose, onScanAgain }: Omit<ReviewProps, 'result'> & {
  value: Extract<QrContent, { kind: 'VCARD' }>;
}) {
  const db = useSQLiteContext();
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [initial] = useState(() => contactFromVCard(value.contact));
  return (
    <ScanReviewSheet title={saved ? 'Contact saved' : 'Review contact'} onClose={onClose} onScanAgain={onScanAgain} busy={busy}>
      {saved ? <Text accessibilityLiveRegion="polite" style={styles.detail}>You can find this contact in your Kyvlo wallet.</Text> :
        <ContactEditor initial={initial} isCurrent={isCurrent} onDraftState={({ busy }) => setBusy(busy)}
          save={(input, allowDuplicate) => createContactsRepository(db).create(input, allowDuplicate)}
          onSaved={() => { setSaved(true); setBusy(false); confirmCardSave(); }} />}
    </ScanReviewSheet>
  );
}

function VaultableReview({ value, isCurrent, onClose, onScanAgain }: Omit<ReviewProps, 'result'> & {
  value: Extract<QrContent, { kind: 'TEXT' | 'WIFI' }>;
}) {
  const db = useSQLiteContext();
  const pending = useRef(false);
  const [working, setWorking] = useState(false);
  const [saved, setSaved] = useState(false);
  const [notice, setNotice] = useState<string>();
  const wifi = value.kind === 'WIFI';
  const protectedText = value.kind === 'TEXT' && needsVaultProtection(value.text, 'other');

  async function perform(action: 'copy' | 'save') {
    if (pending.current || !isCurrent() || (action === 'save' && saved)) return;
    pending.current = true;
    setWorking(true);
    setNotice(undefined);
    try {
      if (action === 'copy') {
        if (value.kind !== 'TEXT' || protectedText) return;
        const copied = await setStringAsync(scanDisplayText(value.text));
        if (isCurrent()) setNotice(copied ? 'Text copied.' : 'Couldn’t copy this text.');
        return;
      }
      const qr = value.kind === 'WIFI' ? serializeWifiQr(value.network) : null;
      if (qr && qr.status !== 'VALID') { setNotice(qr.message); return; }
      await createMobileVaultRepository(db).create({
        title: wifi ? 'Scanned Wi-Fi' : 'Scanned text',
        category: wifi ? 'wifi' : 'other',
        renderType: 'vector',
        payload: value.kind === 'TEXT' ? value.text : qr?.value ?? '',
        isSensitive: wifi || protectedText,
      });
      if (isCurrent()) { setSaved(true); setNotice(wifi || protectedText ? 'Saved as a protected QR.' : 'Saved to QR Vault.'); }
    } catch (error) {
      if (isCurrent()) setNotice(error instanceof VaultError ? error.message : 'The action could not be completed.');
    } finally {
      pending.current = false;
      if (isCurrent()) setWorking(false);
    }
  }

  return (
    <ScanReviewSheet title={wifi ? 'Wi-Fi network' : 'Scanned text'} onClose={onClose} onScanAgain={onScanAgain}>
      {value.kind === 'WIFI' ? (
        <>
          <Text style={styles.value}>{scanDisplayText(value.network.ssid)}</Text>
          <Text style={styles.detail}>{value.network.security === 'nopass' ? 'Open network' : value.network.security}
            {value.network.hidden ? ' · Hidden network' : ''}</Text>
          <Text style={styles.detail}>The password stays hidden. Saving stores this as a protected QR.</Text>
        </>
      ) : protectedText ? (
        <Text style={styles.detail}>This code may contain private data. Save it as a protected QR.</Text>
      ) : <Text selectable style={styles.value}>{scanDisplayText(value.text)}</Text>}
      <View style={styles.actions}>
        {!wifi && !protectedText && <GlassAction label="Copy text" disabled={working} onPress={() => { void perform('copy'); }} />}
        <GlassAction label={saved ? 'Saved to Vault' : wifi || protectedText ? 'Save protected QR' : 'Save to Vault'}
          primary disabled={working || saved} onPress={() => { void perform('save'); }} />
      </View>
      {notice && <Text accessibilityLiveRegion="polite" style={styles.detail}>{notice}</Text>}
    </ScanReviewSheet>
  );
}

const styles = StyleSheet.create({
  value: { ...theme.typography.heading, color: theme.colors.text },
  detail: { ...theme.typography.body, color: theme.colors.textMuted },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm },
});
