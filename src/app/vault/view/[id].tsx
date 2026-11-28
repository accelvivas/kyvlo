import { useFocusEffect, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, AppState, Image, Platform, StyleSheet, Text, View } from 'react-native';

import { GlassAction } from '@/components/common/GlassAction';
import { BrandLogo } from '@/components/common/BrandLogo';
import { CardAction } from '@/components/cards/CardVisuals';
import { GlassSurface } from '@/components/common/GlassSurface';
import { QRBadge, QRHeading, QRPresentation } from '@/components/common/QRPresentation';
import { leaveRoute } from '@/components/common/RecordShell';
import { Screen } from '@/components/common/Screen';
import { ScreenState } from '@/components/common/ScreenState';
import { QRBrightnessGuard } from '@/components/common/QRBrightnessGuard';
import { VectorQr } from '@/components/common/VectorQr';
import { theme } from '@/constants/theme';
import { createMobileVaultRepository } from '@/db/mobileVault';
import type { VaultRepository } from '@/db/vaultRepo';
import { qrProfilePlatform } from '@/utils/scanDestination';
import { VaultError } from '@/db/vaultSecrets';
import { useForegroundRoute } from '@/hooks/useForegroundRoute';
import { useProtectedQr } from '@/hooks/useProtectedQr';
import { useRouteData } from '@/hooks/useRouteData';
import type { PaymentBrand, VaultQr } from '@/types/models';
import { routeId } from '@/utils/routeId';
import { utf8Bytes } from '@/utils/protocolResult';
import { resolveVaultImage } from '@/utils/vaultImageFiles';
import { VAULT_CATEGORIES, VAULT_QR_BYTES } from '@/utils/vaultPolicy';
import { confirmCardSave } from '@/utils/cardHaptics';

export default function VaultItemScreen() {
  const id = routeId(useLocalSearchParams<{ id?: string | string[] }>().id);
  return id ? <VaultRecord key={id} id={id} /> : <Missing />;
}

function Missing() {
  return <Screen><ScreenState kind="error" title="QR not found" detail="This code is unavailable on this device."
    action={{ label: 'Go back', onPress: () => leaveRoute('/vault') }} /></Screen>;
}

function VaultRecord({ id }: { id: string }) {
  const db = useSQLiteContext();
  const repo = useMemo(() => createMobileVaultRepository(db), [db]);
  const load = useCallback(() => repo.get(id), [repo, id]);
  const { result, retry, updateReady } = useRouteData(load);
  if (result.status === 'loading') return <Screen><ScreenState kind="loading" title="Opening QR" /></Screen>;
  if (result.status === 'error') return <Screen><ScreenState kind="error" title="Couldn’t open this code"
    detail="Try reading from local storage again." action={{ label: 'Try again', onPress: retry }} /></Screen>;
  if (!result.value) return <Missing />;
  return <Item item={result.value} repo={repo}
    onUpdate={(updated) => updateReady(() => updated)} />;
}

function Item({ item, repo, onUpdate }: { item: VaultQr; repo: VaultRepository; onUpdate: (item: VaultQr) => void }) {
  const [operation, setOperation] = useState<'pin' | 'delete' | 'cleanup' | 'brand' | null>(null);
  const lock = useRef(false);
  const [notice, setNotice] = useState<string>();
  const [viewing, setViewing] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const foreground = useForegroundRoute();
  const protectedQr = useProtectedQr(repo, item.id, item.isSensitive);
  const disablePrevention = usePreventRemove(operation === 'delete' && !deleted);

  useFocusEffect(useCallback(() => {
    const subscription = AppState.addEventListener('change', (state) => { if (state !== 'active') setViewing(false); });
    return () => { subscription.remove(); setViewing(false); };
  }, []));

  async function togglePin() {
    if (lock.current) return;
    lock.current = true;
    setOperation('pin');
    setNotice(undefined);
    try { onUpdate(await repo.updatePin(item.id, !item.isPinned)); confirmCardSave(); }
    catch (error) { setNotice(error instanceof VaultError ? error.message : 'Couldn’t change the pin. Try again.'); }
    finally { lock.current = false; setOperation(null); }
  }

  async function setPaymentBrand(brand: PaymentBrand | null) {
    if (lock.current || (item.paymentBrand ?? null) === brand) return;
    lock.current = true;
    setOperation('brand');
    setNotice(undefined);
    try { onUpdate(await repo.setPaymentBrand(item.id, brand)); }
    catch { setNotice('Couldn’t save the display logo. Try again.'); }
    finally { lock.current = false; setOperation(null); }
  }

  async function remove() {
    if (lock.current) return;
    lock.current = true;
    setViewing(false);
    if (item.isSensitive) protectedQr.revoke();
    setOperation('delete');
    setNotice(undefined);
    try {
      const removed = await repo.delete(item.id);
      setDeleted(true);
      disablePrevention();
      if (!removed.cleanupPending) leaveRoute('/vault');
    } catch (error) {
      setNotice(error instanceof VaultError ? error.message : 'Couldn’t delete this code. Try again.');
    } finally {
      lock.current = false;
      setOperation(null);
    }
  }

  async function cleanup() {
    if (lock.current) return;
    lock.current = true;
    setOperation('cleanup');
    setNotice(undefined);
    try {
      if (await repo.cleanupOrphans()) setNotice('Some local storage still needs cleanup. Try again from the vault.');
      else leaveRoute('/vault');
    } catch {
      setNotice('Cleanup is still pending. Try again from the vault.');
    } finally {
      lock.current = false;
      setOperation(null);
    }
  }

  if (deleted) return (
    <Screen>
      <ScreenState kind="error" title="Code deleted" detail="Its local file or key still needs cleanup."
        action={operation ? undefined : { label: 'Retry cleanup', onPress: () => { void cleanup(); } }} />
      {notice && <Text style={styles.error}>{notice}</Text>}
      <GlassAction label="Back to vault" disabled={operation !== null} onPress={() => leaveRoute('/vault')} />
    </Screen>
  );

  const category = VAULT_CATEGORIES[item.category];
  const format = item.renderType === 'image' ? 'Original image' : 'Vector QR';
  // The protected symbol stays in the guarded navigation window.
  if (item.isSensitive && protectedQr.state.kind === 'unlocked' && foreground) {
    return <QRPresentation embedded protectedTone eyebrow="PROTECTED QR" title={item.title}
      detail={category + ' · Scan with another device.'} closeLabel="Lock QR" onClose={protectedQr.revoke}>
      <VectorQr value={protectedQr.state.payload} label="Protected QR code" boostBrightness />
    </QRPresentation>;
  }

  return (
    <Screen>
      <View style={styles.group}>
        <QRHeading eyebrow={item.isSensitive ? 'PROTECTED QR' : 'QR VAULT'} title={item.title}
          detail={category + ' · ' + format + (item.isPinned ? ' · Pinned' : '')} protectedTone={item.isSensitive} />
        <GlassSurface variant="quiet" radius={24} style={[styles.panel, item.isSensitive && styles.secure]}>
          <QRBadge locked={item.isSensitive} />
          {item.isSensitive ? <>
            <Text accessibilityRole="header" style={styles.panelTitle}>
              {protectedQr.state.kind === 'authenticating' ? 'Waiting for authentication' : 'QR locked'}
            </Text>
            <Text accessibilityLiveRegion="polite" style={styles.hint}>{protectedQr.state.kind === 'error'
              ? protectedQr.state.message : 'Use your device’s authentication to reveal this code.'}</Text>
            {protectedQr.state.kind === 'authenticating' ? <ActivityIndicator color={theme.cardDeck.protectedInk} /> :
              <CardAction label="Unlock QR" appearance="primary" disabled={!foreground || operation !== null}
                onPress={() => { void protectedQr.unlock(); }} />}
            {Platform.OS === 'ios' && <Text style={styles.hint}>
              Face ID is unavailable in Expo Go. Use your device passcode if offered.
            </Text>}
          </> : <>
            <Text style={styles.hint}>Open a full-size view for scanning from another device.</Text>
            <CardAction label="Show QR" appearance="primary" icon="qr" onPress={() => setViewing(true)} />
          </>}
        </GlassSurface>
        {!item.isSensitive && viewing && foreground && (
          <PublicPreview item={item} repo={repo} onClose={() => setViewing(false)} />
        )}
        <Text style={styles.section}>Manage code</Text>
        {item.category === 'payment' && <View style={styles.brandSettings}>
          <Text style={styles.section}>Display logo</Text>
          <Text style={styles.hint}>Choose a logo for this saved QR. Your choice does not verify its issuer.</Text>
          <View style={styles.options}>
            {([{ id: null, label: 'Generic' }, { id: 'gcash', label: 'GCash' }, { id: 'gotyme', label: 'GoTyme' }, { id: 'maribank', label: 'MariBank (SG)' }] as const).map(({ id, label }) =>
              <CardAction key={label} label={label} selected={(item.paymentBrand ?? null) === id} disabled={operation !== null}
                trailing={id ? <BrandLogo brand={id} placement="payment" framed={false} fallback="payment" /> : undefined}
                onPress={() => { void setPaymentBrand(id); }} />)}
          </View>
        </View>}
        <View style={styles.options}>
          <GlassAction label={item.isPinned ? 'Unpin' : 'Pin'} disabled={operation !== null} onPress={() => { void togglePin(); }} />
          <GlassAction label="Delete code" disabled={operation !== null} onPress={() => {
            Alert.alert('Delete this code?', 'This removes the saved code from this device.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Delete', style: 'destructive', onPress: () => { void remove(); } },
            ]);
          }} />
        </View>
        {notice && <Text accessibilityLiveRegion="polite" style={styles.error}>{notice}</Text>}
      </View>
    </Screen>
  );
}

function PublicPreview({ item, repo, onClose }: { item: VaultQr; repo: VaultRepository; onClose: () => void }) {
  const [state, setState] = useState<{ kind: 'loading' } | { kind: 'error'; message: string } | { kind: 'ready'; value: string }>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [loadedImage, setLoadedImage] = useState(false);
  const { id, imageUri, renderType } = item;
  // The preview mounts only in the foreground and holds public content locally.
  useEffect(() => {
    let active = true;
    async function read() {
      try {
        const value = renderType === 'image' ? await resolveVaultImage(imageUri ?? '') : await repo.getPublicPayload(id);
        if (!active) return;
        setState(renderType === 'vector' && utf8Bytes(value) > VAULT_QR_BYTES ?
          { kind: 'error', message: 'This saved QR is too dense. Recreate it with shorter content.' } : { kind: 'ready', value });
      } catch (error) {
        if (active) setState({ kind: 'error', message: error instanceof VaultError ? error.message : 'The saved QR could not be displayed.' });
      }
    }
    void read();
    return () => { active = false; };
  }, [id, imageUri, renderType, repo, attempt]);

  const category = VAULT_CATEGORIES[item.category];
  const format = renderType === 'image' ? 'Original image' : 'Vector QR';
  const brand = state.kind === 'ready' && renderType === 'vector' ? qrProfilePlatform(state.value) : undefined;

  function preview() {
    if (state.kind === 'loading') return <ScreenState kind="loading" title="Preparing preview" />;
    if (state.kind === 'error') return <ScreenState kind="error" title="QR unavailable" detail={state.message}
      action={{ label: 'Try again', onPress: () => { setState({ kind: 'loading' }); setAttempt((value) => value + 1); } }} />;
    if (renderType === 'image') return <>
      <Image source={{ uri: state.value }} resizeMode="contain" accessibilityLabel="Preserved QR image"
        style={styles.image} onLoad={() => setLoadedImage(true)} onError={() => {
          setLoadedImage(false);
          setState({ kind: 'error', message: 'This copy is unreadable. Delete it and import the original again.' });
        }} />
      {loadedImage && <QRBrightnessGuard />}
    </>;
    return <VectorQr value={state.value} label="Saved QR code" boostBrightness />;
  }

  return (
    <QRPresentation eyebrow={category.toUpperCase() + ' · ' + format.toUpperCase()} title={item.title}
      brand={brand} detail="Scan this code with another device." onClose={onClose}>
      {preview()}
    </QRPresentation>
  );
}

const styles = StyleSheet.create({
  group: { gap: theme.spacing.lg },
  panel: { padding: theme.spacing.lg, alignItems: 'center', gap: theme.spacing.md },
  secure: { borderWidth: 1, borderColor: theme.cardDeck.protectedStroke },
  panelTitle: { ...theme.typography.heading, color: theme.colors.text, textAlign: 'center' },
  section: { ...theme.typography.heading, color: theme.colors.text },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm },
  brandSettings: { gap: theme.spacing.sm },
  error: { ...theme.typography.secondary, color: theme.colors.error },
  hint: { ...theme.typography.secondary, color: theme.colors.textMuted, textAlign: 'center' },
  image: { width: '100%', height: 320, backgroundColor: theme.colors.qrSurface },
});
