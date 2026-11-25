import { useFocusEffect, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, Image, Platform, StyleSheet, Text, View } from 'react-native';

import { GlassAction } from '@/components/common/GlassAction';
import { leaveRoute } from '@/components/common/RecordShell';
import { Screen } from '@/components/common/Screen';
import { ScreenState } from '@/components/common/ScreenState';
import { QRBrightnessGuard } from '@/components/common/QRBrightnessGuard';
import { VectorQr } from '@/components/common/VectorQr';
import { theme } from '@/constants/theme';
import { createMobileVaultRepository } from '@/db/mobileVault';
import type { VaultRepository } from '@/db/vaultRepo';
import { VaultError } from '@/db/vaultSecrets';
import { useForegroundRoute } from '@/hooks/useForegroundRoute';
import { useProtectedQr } from '@/hooks/useProtectedQr';
import { useRouteData } from '@/hooks/useRouteData';
import type { VaultQr } from '@/types/models';
import { routeId } from '@/utils/routeId';
import { utf8Bytes } from '@/utils/protocolResult';
import { resolveVaultImage } from '@/utils/vaultImageFiles';
import { VAULT_CATEGORIES, VAULT_QR_BYTES } from '@/utils/vaultPolicy';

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
    onPin={(updated) => updateReady(() => updated)} />;
}

function Item({ item, repo, onPin }: { item: VaultQr; repo: VaultRepository; onPin: (item: VaultQr) => void }) {
  const [operation, setOperation] = useState<'pin' | 'delete' | 'cleanup' | null>(null);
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
    try { onPin(await repo.updatePin(item.id, !item.isPinned)); }
    catch (error) { setNotice(error instanceof VaultError ? error.message : 'Couldn’t change the pin. Try again.'); }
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

  return (
    <Screen title={item.title} description={[VAULT_CATEGORIES[item.category],
      item.isSensitive ? 'Protected' : item.renderType === 'image' ? 'Original image' : 'Vector QR'].join(' · ')}>
      <View style={styles.group}>
        {item.isSensitive ? (
          protectedQr.state.kind === 'unlocked' && foreground ? (
            <>
              <VectorQr value={protectedQr.state.payload} label="Protected QR code" boostBrightness />
              <GlassAction label="Lock QR" primary onPress={() => protectedQr.revoke()} />
            </>
          ) : protectedQr.state.kind === 'authenticating' ? (
            <ScreenState kind="loading" title="Authenticating" detail="Follow the device prompt. The QR stays locked until it succeeds." />
          ) : (
            <ScreenState kind={protectedQr.state.kind === 'error' ? 'error' : 'empty'} title="QR locked"
              detail={protectedQr.state.kind === 'error' ? protectedQr.state.message : 'Authenticate on this device to show the QR.'}
              action={{ label: 'Unlock QR', onPress: () => { void protectedQr.unlock(); } }} />
          )
        ) : (
          <>
            <GlassAction label={viewing ? 'Hide QR' : 'Show QR'} primary onPress={() => setViewing(!viewing)} />
            {viewing && foreground && <PublicPreview item={item} repo={repo} />}
          </>
        )}
        {Platform.OS === 'ios' && item.isSensitive && protectedQr.state.kind !== 'unlocked' && (
          <Text style={styles.hint}>Face ID is unavailable in Expo Go. Use your device passcode if the system offers it.</Text>
        )}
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

function PublicPreview({ item, repo }: { item: VaultQr; repo: VaultRepository }) {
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

  if (state.kind === 'loading') return <ScreenState kind="loading" title="Preparing preview" />;
  if (state.kind === 'error') return <ScreenState kind="error" title="QR unavailable" detail={state.message}
    action={{ label: 'Try again', onPress: () => { setState({ kind: 'loading' }); setAttempt((value) => value + 1); } }} />;
  if (renderType === 'image') return (
    <>
      <Image source={{ uri: state.value }} resizeMode="contain" accessibilityLabel="Preserved QR image"
        style={styles.image} onLoad={() => setLoadedImage(true)} onError={() => {
          setLoadedImage(false);
          setState({ kind: 'error', message: 'This copy is unreadable. Delete it and import the original again.' });
        }} />
      {loadedImage && <QRBrightnessGuard />}
    </>
  );
  return <VectorQr value={state.value} label="Saved QR code" boostBrightness />;
}

const styles = StyleSheet.create({
  group: { marginTop: theme.spacing.lg, gap: theme.spacing.md },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm },
  error: { ...theme.typography.secondary, color: theme.colors.error },
  hint: { ...theme.typography.secondary, color: theme.colors.textMuted },
  image: { width: '100%', height: 320, backgroundColor: theme.colors.qrSurface },
});
