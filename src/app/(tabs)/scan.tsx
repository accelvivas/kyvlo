import { Camera, CameraView } from 'expo-camera';
import { useFocusEffect } from 'expo-router';
import { useCallback, useContext, useRef, useState } from 'react';
import { AppState, Linking, Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GlassAction } from '@/components/common/GlassAction';
import { GlassTabContext } from '@/components/common/GlassTabScene';
import { Screen } from '@/components/common/Screen';
import { ScreenState } from '@/components/common/ScreenState';
import { ScanResult } from '@/components/scan/ScanResult';
import { theme } from '@/constants/theme';
import { VaultError } from '@/db/vaultSecrets';
import { useForegroundRoute } from '@/hooks/useForegroundRoute';
import { classifyQr } from '@/utils/qrClassifier';
import { canMountScanner, createScanSession } from '@/utils/scanSession';
import { scannedQrPayload } from '@/utils/scannedQrPayload';
import { detectVaultGalleryImage, galleryDetectionMessage, pickVaultGalleryImage, waitForGalleryForeground, type GalleryImage } from '@/utils/vaultGallery';
import { releaseVaultPickerImage } from '@/utils/vaultImageFiles';

const qrOnly = { barcodeTypes: ['qr'] as ['qr'] };
type Permission = Awaited<ReturnType<typeof Camera.getCameraPermissionsAsync>>;
type Review = { ticket: number; result: ReturnType<typeof classifyQr> };

export default function ScanScreen() {
  const [gate] = useState(createScanSession);
  const [session, setSession] = useState(gate.current);
  const [review, setReview] = useState<Review | null>(null);
  const [permission, setPermission] = useState<Permission | null>(null);
  const [permissionBusy, setPermissionBusy] = useState(false);
  const [available, setAvailable] = useState(Platform.OS !== 'web');
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraFailed, setCameraFailed] = useState(false);
  const [torch, setTorch] = useState(false);
  const [targetHeight, setTargetHeight] = useState(0);
  const [notice, setNotice] = useState<string>();
  const route = useRef(false);
  const permissionRevision = useRef(0);
  const busyPermission = useRef(false);
  const galleryDecode = useRef<AbortController | null>(null);
  const foreground = useForegroundRoute();
  const tab = useContext(GlassTabContext);
  const { width, height } = useWindowDimensions();
  const target = Math.min(300, Math.floor(width * 0.72), Math.floor(height * 0.38), Math.floor(targetHeight));

  const refreshPermission = useCallback(async () => {
    const revision = ++permissionRevision.current;
    if (Platform.OS === 'web') return;
    setPermission(null);
    try {
      const current = await Camera.getCameraPermissionsAsync();
      // SDK 58 exposes this probe on web. Native platforms can report failures on mount.
      const hardware = await CameraView.isAvailableAsync().catch(() => true);
      if (!route.current || revision !== permissionRevision.current || AppState.currentState !== 'active') return;
      setPermission(current);
      setAvailable(hardware);
    } catch {
      if (route.current && revision === permissionRevision.current) {
        setAvailable(false);
        setNotice('Camera availability could not be checked.');
      }
    }
  }, []);

  useFocusEffect(useCallback(() => {
    route.current = true;
    if (AppState.currentState === 'active') void refreshPermission();
    const state = AppState.addEventListener('change', (next) => {
      if (next === 'active') { void refreshPermission(); return; }
      if (next === 'background') galleryDecode.current?.abort();
      permissionRevision.current++;
      setSession(gate.interrupt(true));
      setReview(null);
      setCameraReady(false);
      setTorch(false);
      if (gate.current().phase !== 'gallery') setNotice(undefined);
    });
    return () => {
      route.current = false;
      galleryDecode.current?.abort();
      permissionRevision.current++;
      state.remove();
      setSession(gate.interrupt());
      setReview(null);
      setCameraReady(false);
      setTorch(false);
      setNotice(undefined);
    };
  }, [gate, refreshPermission]));

  function stillActive() { return route.current && AppState.currentState === 'active'; }

  async function requestPermission() {
    if (!stillActive() || busyPermission.current) return;
    busyPermission.current = true;
    setPermissionBusy(true);
    permissionRevision.current++;
    try {
      await Camera.requestCameraPermissionsAsync();
      if (stillActive()) await refreshPermission();
    } catch {
      if (stillActive()) setNotice('Couldn’t request camera access. Try again or scan a photo.');
    } finally {
      busyPermission.current = false;
      setPermissionBusy(false);
    }
  }

  function present(ticket: number, payload: string) {
    setTorch(false);
    setCameraReady(false);
    setNotice(undefined);
    setReview({ ticket, result: classifyQr(payload) });
  }

  function scanAgain() {
    setReview(null);
    setNotice(undefined);
    setCameraFailed(false);
    setCameraReady(false);
    setTorch(false);
    setSession(gate.scanAgain());
  }

  function closeReview() {
    setReview(null);
    setSession(gate.interrupt());
  }

  async function scanGallery() {
    if (!stillActive()) return;
    const started = gate.beginGallery();
    if (!started) return;
    setSession(started);
    setCameraReady(false);
    setTorch(false);
    setNotice(undefined);
    let image: GalleryImage | null = null;
    let controller: AbortController | undefined;
    try {
      image = await pickVaultGalleryImage();
      const active = image && await waitForGalleryForeground() && stillActive() &&
        gate.current().phase === 'gallery' && gate.current().ticket === started.ticket;
      controller = new AbortController();
      if (active) galleryDecode.current = controller;
      const result = active && image ? await detectVaultGalleryImage(image, controller.signal) : undefined;
      const payload = stillActive() && !controller.signal.aborted && result?.kind === 'one' ? result.payload : undefined;
      const finished = gate.finishGallery(started.ticket, Boolean(payload));
      if (!finished) return;
      setSession(finished);
      if (payload) present(finished.ticket, payload);
      else if (stillActive() && result && result.kind !== 'one' && result.kind !== 'cancelled') {
        setNotice(result.kind === 'multiple' || result.kind === 'none'
          ? 'Choose a photo with one clearly visible QR code, or crop it first.'
          : galleryDetectionMessage(result));
      }
    } catch (error) {
      const finished = gate.finishGallery(started.ticket, false);
      if (finished && route.current) {
        setSession(finished);
        setNotice(error instanceof VaultError ? error.message : 'Couldn’t read that image.');
      }
    } finally {
      if (galleryDecode.current === controller) galleryDecode.current = null;
      if (image) releaseVaultPickerImage(image.uri);
    }
  }

  const showCamera = canMountScanner({
    foreground, granted: permission?.granted === true, available: available && !cameraFailed, phase: session.phase,
  });
  const galleryAction = <GlassAction label={session.phase === 'gallery' ? 'Reading photo…' : 'Scan from gallery'}
    disabled={session.phase === 'gallery'} onPress={() => { void scanGallery(); }} />;
  const currentReview = review && foreground && session.phase === 'review' ? review : null;

  if (showCamera) return (
    <View style={styles.camera}>
      <CameraView
        key={session.ticket}
        style={StyleSheet.absoluteFill}
        facing="back"
        enableTorch={torch}
        barcodeScannerSettings={qrOnly}
        onCameraReady={() => {
          if (stillActive() && gate.current().ticket === session.ticket) setCameraReady(true);
        }}
        onMountError={() => {
          if (!stillActive() || gate.current().ticket !== session.ticket) return;
          setTorch(false);
          setCameraReady(false);
          setCameraFailed(true);
          setNotice(torch ? 'Camera interrupted. Retry with the torch off.' : 'Couldn’t start the camera.');
        }}
        onBarcodeScanned={(event) => {
          if (event.type !== 'qr') return;
          const accepted = gate.capture(session.ticket, stillActive());
          if (!accepted) return;
          setSession(accepted);
          present(accepted.ticket, scannedQrPayload(event));
        }}
      />
      <SafeAreaView pointerEvents="box-none" edges={['top', 'left', 'right']}
        style={[styles.overlay, { paddingBottom: (tab?.bottomInset ?? 0) + theme.spacing.sm }]}>
        <Text accessibilityRole="header" style={styles.cameraTitle}>Scan QR</Text>
        <View pointerEvents="none" style={styles.targetArea}
          onLayout={({ nativeEvent }) => setTargetHeight(nativeEvent.layout.height)}>
          {target >= theme.spacing.xxl && <View accessible={false} importantForAccessibility="no-hide-descendants"
            style={{ width: target, height: target }}>
            <View style={[styles.corner, styles.topLeft]} />
            <View style={[styles.corner, styles.topRight]} />
            <View style={[styles.corner, styles.bottomLeft]} />
            <View style={[styles.corner, styles.bottomRight]} />
          </View>}
        </View>
        <View style={styles.controls}>
          <Text accessibilityLiveRegion="polite" style={styles.instruction}>
            {notice || (cameraReady ? 'Align a QR code inside the frame.' : 'Starting camera…')}
          </Text>
          <View style={styles.actions}>
            <GlassAction label={torch ? 'Turn torch off' : 'Request torch'} disabled={!cameraReady} selected={torch}
              onPress={() => { setNotice(torch ? undefined : 'Torch availability depends on your rear camera.'); setTorch(!torch); }} />
            {galleryAction}
          </View>
        </View>
      </SafeAreaView>
    </View>
  );

  return (
    <Screen variant="tab" title="Scan QR" captureForTabBlur={false}>
      <View style={styles.fallback}>
        {session.phase === 'gallery' ? <ScreenState kind="loading" title="Reading photo" /> :
          session.phase === 'paused' ? <ScreenState kind="empty" title="Scanner paused" detail="Start a new scan when you’re ready."
            action={{ label: 'Scan Again', onPress: scanAgain }} /> :
          session.phase === 'review' ? null :
          cameraFailed ? <ScreenState kind="error" title="Camera couldn’t start" detail="Retry or use a photo from your gallery."
            action={{ label: 'Retry camera', onPress: scanAgain }} /> :
          !available ? <ScreenState kind="empty" title="Camera unavailable" detail="Use the gallery if this device can select photos."
            action={Platform.OS === 'web' ? undefined : { label: 'Check again', onPress: () => { void refreshPermission(); } }} /> :
          !permission || permissionBusy ? <ScreenState kind="loading" title="Checking camera access" /> :
          !permission.granted && !permission.canAskAgain ? <ScreenState kind="permission-denied" title="Camera access blocked"
            detail="Allow camera access in your device settings, or scan a photo."
            action={{ label: 'Open settings', onPress: () => {
              void Linking.openSettings().catch(() => setNotice('Couldn’t open settings. Open them from your device.'));
            } }} /> :
          !permission.granted ? <ScreenState kind="permission-denied"
            title={permission.status === 'undetermined' ? 'Allow camera access' : 'Camera access denied'}
            detail="Camera access is used only to scan a QR in this tab. You can also scan a photo."
            action={{ label: permission.status === 'undetermined' ? 'Allow camera' : 'Try permission again',
              onPress: () => { void requestPermission(); } }} /> : null}
        {notice && <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text>}
        {session.phase !== 'review' && galleryAction}
      </View>
      {currentReview && (
        <ScanResult key={currentReview.ticket} result={currentReview.result}
          isCurrent={() => stillActive() && gate.isReview(currentReview.ticket)}
          onClose={() => { if (gate.isReview(currentReview.ticket)) closeReview(); }}
          onScanAgain={() => { if (gate.isReview(currentReview.ticket)) scanAgain(); }} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  camera: { flex: 1, backgroundColor: theme.camera.dark },
  overlay: { flex: 1, paddingHorizontal: theme.spacing.lg },
  cameraTitle: {
    ...theme.typography.largeTitle, color: theme.colors.text, alignSelf: 'flex-start',
    backgroundColor: theme.camera.dark, borderRadius: theme.radius.md, overflow: 'hidden',
    padding: theme.spacing.sm, marginTop: theme.spacing.sm,
  },
  targetArea: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  corner: {
    position: 'absolute', width: theme.spacing.lg, height: theme.spacing.lg,
    borderColor: theme.camera.bright, borderRadius: theme.radius.sm,
  },
  topLeft: { top: 0, left: 0, borderTopWidth: 3, borderLeftWidth: 3 },
  topRight: { top: 0, right: 0, borderTopWidth: 3, borderRightWidth: 3 },
  bottomLeft: { bottom: 0, left: 0, borderBottomWidth: 3, borderLeftWidth: 3 },
  bottomRight: { bottom: 0, right: 0, borderBottomWidth: 3, borderRightWidth: 3 },
  controls: { gap: theme.spacing.sm, alignItems: 'center' },
  instruction: {
    ...theme.typography.body, color: theme.colors.text, backgroundColor: theme.camera.dark,
    textAlign: 'center', padding: theme.spacing.sm, borderRadius: theme.radius.md, overflow: 'hidden',
  },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: theme.spacing.xs },
  fallback: { marginTop: theme.spacing.md, alignItems: 'flex-start', gap: theme.spacing.sm },
  notice: { ...theme.typography.body, color: theme.colors.error },
});
