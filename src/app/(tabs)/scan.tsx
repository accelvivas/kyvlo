import { Camera, CameraView } from 'expo-camera';
import { Link, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useContext, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, AppState, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { CardAction, CardIcon, DeckAtmosphere } from '@/components/cards/CardVisuals';
import { GlassSurface } from '@/components/common/GlassSurface';
import { GlassTabContext } from '@/components/common/GlassTabScene';
import { ScreenState } from '@/components/common/ScreenState';
import { ScannerGuides } from '@/components/scan/ScannerGuides';
import { ScanResult } from '@/components/scan/ScanResult';
import { theme } from '@/constants/theme';
import { VaultError } from '@/db/vaultSecrets';
import { useForegroundRoute } from '@/hooks/useForegroundRoute';
import { confirmCardSave } from '@/utils/cardHaptics';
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
  const [notice, setNotice] = useState<string>();
  const [galleryRetry, setGalleryRetry] = useState<'retry' | 'crop'>();
  const [readingPhoto, setReadingPhoto] = useState(false);
  const route = useRef(false);
  const heading = useRef<ComponentRef<typeof Text>>(null);
  const permissionRevision = useRef(0);
  const busyPermission = useRef(false);
  const galleryDecode = useRef<AbortController | null>(null);
  const foreground = useForegroundRoute();
  const tab = useContext(GlassTabContext);
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const compact = height < 720;
  const horizontal = compact ? theme.spacing.md : theme.spacing.lg;
  const finderSize = Math.floor(Math.min(440, width - insets.left - insets.right - horizontal * 2, Math.max(180, height * 0.51)));
  const bottomInset = tab?.bottomInset ?? insets.bottom;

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
      if (gate.current().phase !== 'gallery') {
        setNotice(undefined);
        setGalleryRetry(undefined);
      }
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
      setGalleryRetry(undefined);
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
    setGalleryRetry(undefined);
    const result = classifyQr(payload);
    if (result.status === 'VALID') confirmCardSave();
    setReview({ ticket, result });
  }

  function scanAgain() {
    setReview(null);
    setNotice(undefined);
    setGalleryRetry(undefined);
    setCameraFailed(false);
    setCameraReady(false);
    setTorch(false);
    setSession(gate.scanAgain());
  }

  function resumeAfterReview(ticket: number) {
    if (!gate.isReview(ticket)) return;
    scanAgain();
    // Wait for the native modal to dismiss before returning assistive focus to the scanner.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const node = heading.current;
      if (node && stillActive() && gate.current().phase === 'camera') {
        AccessibilityInfo.sendAccessibilityEvent(node, 'focus');
      }
    }));
  }

  async function scanGallery(crop = false) {
    if (!stillActive()) return;
    const started = gate.beginGallery();
    if (!started) return;
    setSession(started);
    setCameraReady(false);
    setTorch(false);
    setNotice(undefined);
    setGalleryRetry(undefined);
    setReadingPhoto(false);
    let image: GalleryImage | null = null;
    let controller: AbortController | undefined;
    try {
      image = await pickVaultGalleryImage({ crop });
      const active = image && await waitForGalleryForeground() && stillActive() &&
        gate.current().phase === 'gallery' && gate.current().ticket === started.ticket;
      controller = new AbortController();
      if (active) {
        galleryDecode.current = controller;
        setReadingPhoto(true);
      }
      const result = active && image ? await detectVaultGalleryImage(image, controller.signal) : undefined;
      const payload = stillActive() && !controller.signal.aborted && result?.kind === 'one' ? result.payload : undefined;
      const finished = gate.finishGallery(started.ticket, Boolean(payload));
      if (!finished) return;
      setSession(finished);
      if (payload) present(finished.ticket, payload);
      else if (stillActive() && result && result.kind !== 'one' && result.kind !== 'cancelled') {
        setNotice(galleryDetectionMessage(result));
        setGalleryRetry(result.kind === 'multiple' || result.kind === 'none' ? 'crop' : 'retry');
      }
    } catch (error) {
      const finished = gate.finishGallery(started.ticket, false);
      if (finished && route.current) {
        setSession(finished);
        setNotice(error instanceof VaultError ? error.message : 'Couldn’t read that image.');
        setGalleryRetry('retry');
      }
    } finally {
      if (galleryDecode.current === controller) galleryDecode.current = null;
      if (image) releaseVaultPickerImage(image.uri);
    }
  }

  const showCamera = canMountScanner({
    foreground, granted: permission?.granted === true, available: available && !cameraFailed, phase: session.phase,
  });
  const currentReview = review && foreground && session.phase === 'review' ? review : null;
  const detected = currentReview?.result.status === 'VALID';
  const galleryBusy = session.phase === 'gallery';
  const status = detected ? 'QR code detected' :
    currentReview ? 'Scan complete' :
      galleryBusy ? (readingPhoto ? 'Reading QR from image…' : 'Choose a photo with a QR code') :
        showCamera ? (cameraReady ? 'Position a QR code within the frame' : 'Starting camera…') : undefined;

  function cameraFallback() {
    if (currentReview || galleryBusy) return null;
    if (session.phase === 'paused') return <ScreenState kind="empty" title="Scanner paused" detail="Start a new scan when you’re ready."
      action={{ label: 'Scan again', onPress: scanAgain }} />;
    if (cameraFailed) return <ScreenState kind="error" title="Camera couldn’t start" detail="Retry or use a photo from your gallery."
      action={{ label: 'Retry camera', onPress: scanAgain }} />;
    if (!available) return <ScreenState kind="empty" title="Camera unavailable"
      detail={Platform.OS === 'web' ? 'Open Kyvlo on Android or iOS to scan with the camera or gallery.' : 'You can still scan a QR from your gallery.'}
      action={Platform.OS === 'web' ? undefined : { label: 'Check again', onPress: () => { void refreshPermission(); } }} />;
    if (!permission || permissionBusy) return <ScreenState kind="loading" title="Checking camera access" />;
    if (!permission.granted && !permission.canAskAgain) return <ScreenState kind="permission-denied" title="Camera access blocked"
      detail="Allow camera access in your device settings, or scan a photo."
      action={{ label: 'Open settings', onPress: () => {
        void Linking.openSettings().catch(() => setNotice('Couldn’t open settings. Open them from your device.'));
      } }} />;
    if (!permission.granted) return <ScreenState kind="permission-denied"
      title={permission.status === 'undetermined' ? 'Allow camera access' : 'Camera access denied'}
      detail="Kyvlo uses the camera to read QR codes in this tab. You can also scan a photo."
      action={{ label: permission.status === 'undetermined' ? 'Allow camera' : 'Try permission again',
        onPress: () => { void requestPermission(); } }} />;
    return null;
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <DeckAtmosphere />
      <ScrollView style={styles.scroll} scrollIndicatorInsets={{ bottom: bottomInset }}
        contentContainerStyle={{ paddingHorizontal: horizontal, paddingTop: compact ? theme.spacing.compact : theme.spacing.md,
          paddingBottom: bottomInset + theme.spacing.lg }}>
        <View style={[styles.content, { maxWidth: finderSize, gap: compact ? theme.spacing.md : theme.spacing.lg }]}
          accessibilityElementsHidden={!!currentReview} importantForAccessibility={currentReview ? 'no-hide-descendants' : 'auto'}>
          <View style={styles.header}>
            <View style={styles.masthead}>
              <Text accessibilityLabel="Kyvlo" style={styles.wordmark}>KYVLO</Text>
              <View style={styles.tools}>
                <CardAction label={torch ? 'Turn flashlight off' : 'Turn flashlight on'} icon="torch" compact
                  disabled={!showCamera || !cameraReady} selected={torch} onPress={() => {
                    setNotice(torch ? undefined : 'Flashlight availability depends on your rear camera.');
                    setGalleryRetry(undefined);
                    setTorch(!torch);
                  }} />
                <CardAction label="Scan from gallery" icon="gallery" compact disabled={galleryBusy || Platform.OS === 'web'}
                  onPress={() => { void scanGallery(); }} />
              </View>
            </View>
            <Text ref={heading} accessible accessibilityRole="header" style={styles.title}>Scan</Text>
            <View style={styles.accent} />
            <Text style={styles.description}>Scan QR codes to open links, review Wi-Fi settings, or save them to your QR Vault.</Text>
          </View>
          <View style={styles.reader}>
            <View style={[styles.frame, showCamera || currentReview ? { height: finderSize } : { minHeight: finderSize }]}>
              {showCamera && (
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
                    setGalleryRetry(undefined);
                    setNotice(torch ? 'Camera interrupted. Retry with the flashlight off.' : 'Couldn’t start the camera.');
                  }}
                  onBarcodeScanned={(event) => {
                    if (event.type !== 'qr') return;
                    const accepted = gate.capture(session.ticket, stillActive());
                    if (!accepted) return;
                    setSession(accepted);
                    present(accepted.ticket, scannedQrPayload(event));
                  }}
                />
              )}
              {!showCamera && !currentReview && <View style={styles.placeholder}>
                <View accessible={false} importantForAccessibility="no-hide-descendants" style={styles.scanIcon}>
                  <CardIcon name={galleryBusy ? 'gallery' : 'qr'} size={theme.icon.lg} color={theme.colors.focus} />
                </View>
                {galleryBusy ? <ScreenState kind="loading" title={readingPhoto ? 'Reading photo' : 'Opening gallery'} /> : cameraFallback()}
              </View>}
              <ScannerGuides size={finderSize} state={detected ? 'detected' : showCamera && cameraReady ? 'active' : 'waiting'} />
              <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.frameEdge, detected && styles.detected]} />
            </View>
            {status && <GlassSurface variant="quiet" radius={24} style={styles.status}>
              <View style={styles.statusContent}>
                <View style={[styles.dot, showCamera && cameraReady && styles.readyDot, detected && styles.successDot]} />
                <Text accessibilityLiveRegion="polite" style={styles.statusText}>{status}</Text>
              </View>
            </GlassSurface>}
            {notice && <GlassSurface variant="quiet" radius={16}>
              <View style={styles.notice}>
                <Text accessibilityLiveRegion="polite" style={styles.noticeText}>{notice}</Text>
                {galleryRetry && <View style={styles.retryActions}>
                  <CardAction label="Choose another photo" icon="gallery" onPress={() => { void scanGallery(); }} />
                  {galleryRetry === 'crop' && <CardAction label="Choose and crop" onPress={() => { void scanGallery(true); }} />}
                </View>}
              </View>
            </GlassSurface>}
          </View>
          <View style={styles.quickActions}>
            <ScanShortcut label="QR Vault" icon="professional" href="/vault" />
            <View style={styles.divider} />
            <ScanShortcut label="Create QR" icon="plus" href="/vault/add" push />
          </View>
        </View>
      </ScrollView>
      {currentReview && (
        <ScanResult key={currentReview.ticket} result={currentReview.result}
          isCurrent={() => stillActive() && gate.isReview(currentReview.ticket)}
          onClose={() => resumeAfterReview(currentReview.ticket)}
          onScanAgain={() => resumeAfterReview(currentReview.ticket)} />
      )}
    </SafeAreaView>
  );
}

function ScanShortcut({ label, icon, href, push }: { label: string; icon: 'professional' | 'plus'; href: Href; push?: boolean }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.shortcutColumn}>
      <Link href={href} asChild push={push}>
        <Pressable accessibilityRole="link" accessibilityLabel={label}
          onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
          style={({ pressed }) => [styles.shortcut, pressed && styles.pressed]}>
          <GlassSurface variant="quiet" radius={25} style={[styles.shortcutIcon, icon === 'plus' && styles.createIcon, focused && styles.focus]}>
            <View style={styles.foreground}><CardIcon name={icon} size={theme.icon.lg} /></View>
          </GlassSurface>
          <Text style={styles.shortcutLabel}>{label}</Text>
        </Pressable>
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.background },
  scroll: { flex: 1 },
  content: { alignSelf: 'center', width: '100%' },
  header: { gap: theme.spacing.sm },
  masthead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: theme.spacing.sm },
  wordmark: { flexShrink: 1, fontSize: 25, fontWeight: '900', letterSpacing: -1.4, color: theme.colors.brandMark },
  tools: { flexDirection: 'row', gap: theme.spacing.sm },
  title: { ...theme.typography.largeTitle, fontSize: 34, color: theme.colors.text },
  accent: { height: 3, width: theme.spacing.xl, borderRadius: theme.radius.sm, backgroundColor: theme.colors.accent },
  description: { ...theme.typography.body, color: theme.colors.textMuted },
  reader: { gap: theme.spacing.compact },
  frame: { position: 'relative', backgroundColor: theme.camera.frame, borderRadius: theme.spacing.xl,
    overflow: 'hidden', justifyContent: 'center' },
  frameEdge: { borderRadius: theme.spacing.xl, borderWidth: 1.5, borderColor: theme.camera.stroke,
    borderRightColor: theme.cardDeck.protectedStroke },
  detected: { borderColor: theme.camera.confirmed, borderRightColor: theme.camera.confirmed },
  placeholder: { margin: theme.spacing.xl, padding: theme.spacing.md, borderRadius: theme.radius.lg,
    backgroundColor: theme.camera.frame, alignSelf: 'center' },
  scanIcon: { alignSelf: 'flex-start', padding: theme.spacing.sm, borderRadius: theme.radius.lg,
    backgroundColor: theme.cardDeck.control, borderWidth: theme.border.width, borderColor: theme.glass.border },
  status: { alignSelf: 'center', maxWidth: '100%' },
  statusContent: { paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.compact, flexDirection: 'row',
    alignItems: 'center', justifyContent: 'center', gap: theme.spacing.sm, zIndex: 1 },
  statusText: { ...theme.typography.secondary, color: theme.colors.text, textAlign: 'center', flexShrink: 1 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: theme.camera.guide },
  readyDot: { backgroundColor: theme.camera.beam },
  successDot: { backgroundColor: theme.camera.confirmed },
  notice: { gap: theme.spacing.compact, padding: theme.spacing.compact, zIndex: 1 },
  noticeText: { ...theme.typography.body, color: theme.colors.textMuted },
  retryActions: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm },
  quickActions: { flexDirection: 'row', alignItems: 'center', paddingVertical: theme.spacing.sm },
  divider: { width: theme.border.width, height: theme.spacing.xxl, backgroundColor: theme.glass.border },
  shortcutColumn: { flex: 1, minWidth: 0 },
  shortcut: { width: '100%', alignItems: 'center', paddingHorizontal: theme.spacing.xs, gap: theme.spacing.sm },
  shortcutIcon: { width: 50, height: 50, alignSelf: 'center', alignItems: 'center', justifyContent: 'center',
    backgroundColor: theme.cardDeck.control },
  createIcon: { borderWidth: theme.border.width, borderColor: theme.cardDeck.protectedStroke, backgroundColor: theme.cardDeck.protectedSurface },
  focus: { borderWidth: 2, borderColor: theme.colors.focus },
  foreground: { zIndex: 1 },
  pressed: { opacity: 0.72 },
  shortcutLabel: { ...theme.typography.secondary, color: theme.colors.text, textAlign: 'center' },
});
