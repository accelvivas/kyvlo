import { setStringAsync } from 'expo-clipboard';
import { useSQLiteContext } from 'expo-sqlite';
import { useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { GlassAction } from '@/components/common/GlassAction';
import { ContactEditor } from '@/components/contacts/ContactEditor';
import { theme } from '@/constants/theme';
import { createContactsRepository } from '@/db/contactsRepo';
import { createMobileVaultRepository } from '@/db/mobileVault';
import { VaultError } from '@/db/vaultSecrets';
import { confirmCardSave } from '@/utils/cardHaptics';
import { contactFromVCard, exportContact } from '@/utils/contactWallet';
import type { QrContent } from '@/utils/qrClassifier';
import { inspectPayload, type ProtocolResult } from '@/utils/protocolResult';
import { describeScanDestination } from '@/utils/scanDestination';
import { scanDisplayText } from '@/utils/scanSession';
import { needsVaultProtection, VAULT_QR_BYTES } from '@/utils/vaultPolicy';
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
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState<string>();
  const exportPending = useRef(false);

  async function exportScannedContact() {
    if (exportPending.current || busy || !isCurrent()) return;
    exportPending.current = true;
    setExporting(true);
    setNotice(undefined);
    const outcome = await exportContact(initial, async (data) => {
      const { Contact } = await import('expo-contacts');
      return isCurrent() ? Contact.presentCreateForm(data) : false;
    });
    exportPending.current = false;
    if (!isCurrent()) return;
    setExporting(false);
    setNotice({
      created: 'Saved to Phone Contacts.', canceled: 'Phone contact export canceled.',
      denied: 'The device restricted access to the contact form.',
      unavailable: 'The native contact form is unavailable on this device.',
    }[outcome]);
  }

  return (
    <ScanReviewSheet title={saved ? 'Contact saved' : 'Contact detected'} icon="contact"
      onClose={onClose} onScanAgain={onScanAgain} busy={busy || exporting}>
      {saved ? <Text accessibilityLiveRegion="polite" style={styles.detail}>You can find this contact in your Kyvlo wallet.</Text> :
        <ContactEditor initial={initial} isCurrent={() => isCurrent() && !exportPending.current} onDraftState={({ busy }) => setBusy(busy)}
          save={(input, allowDuplicate) => createContactsRepository(db).create(input, allowDuplicate)}
          onSaved={() => { setSaved(true); setBusy(false); confirmCardSave(); }} />}
      {(Platform.OS === 'android' || Platform.OS === 'ios') && <View style={styles.actions}>
        <GlassAction label={exporting ? 'Opening Phone Contacts…' : 'Export scanned contact to Phone Contacts'}
          disabled={busy || exporting} onPress={() => { void exportScannedContact(); }} />
      </View>}
      {notice && <Text accessibilityLiveRegion="polite" style={styles.detail}>{notice}</Text>}
    </ScanReviewSheet>
  );
}

function VaultableReview({ value, isCurrent, onClose, onScanAgain }: Omit<ReviewProps, 'result'> & {
  value: Exclude<QrContent, { kind: 'VCARD' }>;
}) {
  const db = useSQLiteContext();
  const pending = useRef(false);
  const [working, setWorking] = useState(false);
  const [saved, setSaved] = useState(false);
  const [notice, setNotice] = useState<string>();
  const wifi = value.kind === 'WIFI';
  const link = value.kind === 'URL' ? describeScanDestination(value.destination) : undefined;
  const payment = value.kind === 'PAYMENT' || link?.kind === 'payment';
  const protectedText = value.kind === 'TEXT' && needsVaultProtection(value.text, 'other');
  const [details, setDetails] = useState(false);
  const qr = value.kind === 'WIFI' ? serializeWifiQr(value.network) : null;
  const payload = value.kind === 'TEXT' ? value.text : value.kind === 'URL' ? value.destination.href :
    value.kind === 'PAYMENT' ? value.payload : qr?.status === 'VALID' ? qr.value : '';
  const protectOnSave = wifi || payment || protectedText || (value.kind === 'URL' && /[?#]/.test(payload));
  const canSave = !inspectPayload(payload, VAULT_QR_BYTES);

  async function perform(action: 'copy' | 'save') {
    if (pending.current || !isCurrent() || (action === 'save' && (saved || !canSave))) return;
    pending.current = true;
    setWorking(true);
    setNotice(undefined);
    try {
      if (action === 'copy') {
        if (value.kind !== 'URL' && (value.kind !== 'TEXT' || protectedText)) return;
        const label = value.kind === 'URL' ? 'Link' : 'Text';
        const copied = await setStringAsync(value.kind === 'URL' ? value.destination.href : scanDisplayText(value.text));
        if (isCurrent()) setNotice(copied ? label + ' copied.' : 'Couldn’t copy this value.');
        return;
      }
      await createMobileVaultRepository(db).create({
        title: wifi ? 'Scanned Wi-Fi' : payment ? 'Scanned payment QR' : value.kind === 'URL' ? 'Scanned link' : 'Scanned text',
        category: wifi ? 'wifi' : payment ? 'payment' : 'other',
        renderType: 'vector',
        payload,
        isSensitive: protectOnSave,
      });
      if (isCurrent()) {
        confirmCardSave();
        setSaved(true);
        setNotice(protectOnSave ? 'Saved as a protected QR.' : 'Saved to QR Vault.');
      }
    } catch (error) {
      if (isCurrent()) setNotice(error instanceof VaultError ? error.message : 'The action could not be completed.');
    } finally {
      pending.current = false;
      if (isCurrent()) setWorking(false);
    }
  }

  const saveAction = canSave ? <GlassAction label={saved ? 'Saved to Vault' : 'Save to Vault'}
    primary={wifi || protectedText} disabled={working || saved} onPress={() => { void perform('save'); }} /> : null;
  const feedback = notice && <Text accessibilityLiveRegion="polite" style={styles.detail}>{notice}</Text>;

  if (value.kind === 'URL') return <SafeLinkModal destination={value.destination} isCurrent={isCurrent}
    onClose={onClose} onScanAgain={onScanAgain} busy={working} scanActions={<>
      <View style={styles.actions}>
        <GlassAction label="Copy Link" disabled={working} onPress={() => { void perform('copy'); }} />
        {saveAction}
      </View>
      {feedback}
    </>} />;

  return (
    <ScanReviewSheet title={wifi ? 'Wi-Fi network detected' : payment ? 'Payment QR detected' : 'Text detected'}
      icon={wifi ? 'wifi' : payment ? 'payment' : 'text'} onClose={onClose} onScanAgain={onScanAgain} busy={working}>
      {value.kind === 'WIFI' ? (
        <>
          <Text style={styles.value}>{scanDisplayText(value.network.ssid)}</Text>
          <Text style={styles.detail}>{value.network.security === 'nopass' ? 'Open network' : value.network.security}
            {value.network.hidden ? ' · Hidden network' : ''}</Text>
          <Text style={styles.detail}>Use your device’s Wi-Fi settings to select this network. For a secured network, get the password from its owner.</Text>
        </>
      ) : value.kind === 'PAYMENT' ? (
        <Text style={styles.detail}>{details
          ? 'This QR contains structured payment data. Use the scanner in a compatible payment app and verify the recipient there.'
          : 'This code carries payment data for a compatible payment app.'}</Text>
      ) : protectedText ? (
        <Text style={styles.detail}>This code may contain private data. Save it as a protected QR.</Text>
      ) : <Text selectable style={styles.value}>{scanDisplayText(value.text)}</Text>}
      <View style={styles.actions}>
        {value.kind === 'TEXT' && !protectedText && <GlassAction label="Copy Text" primary disabled={working} onPress={() => { void perform('copy'); }} />}
        {payment && <GlassAction label={details ? 'Hide Payment Details' : 'Show Payment Details'} selected={details}
          primary onPress={() => setDetails(!details)} />}
        {saveAction}
      </View>
      {!canSave && <Text style={styles.detail}>This code exceeds the Vault’s storage limit for scannable vectors.</Text>}
      {feedback}
    </ScanReviewSheet>
  );
}

const styles = StyleSheet.create({
  value: { ...theme.typography.heading, color: theme.colors.text },
  detail: { ...theme.typography.body, color: theme.colors.textMuted },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm },
});
