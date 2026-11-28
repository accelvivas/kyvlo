import { router, useFocusEffect, usePreventRemove } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Image, StyleSheet, Text, TextInput, View } from 'react-native';

import { GlassAction } from '@/components/common/GlassAction';
import { CardAction, CardIcon } from '@/components/cards/CardVisuals';
import { GlassSurface } from '@/components/common/GlassSurface';
import { QRBadge, QRHeading, QRPresentation } from '@/components/common/QRPresentation';
import { leaveRoute } from '@/components/common/RecordShell';
import { Screen } from '@/components/common/Screen';
import { VectorQr } from '@/components/common/VectorQr';
import { GalleryCrop } from '@/components/vault/GalleryCrop';
import { theme } from '@/constants/theme';
import { confirmCardSave } from '@/utils/cardHaptics';
import { createMobileVaultRepository } from '@/db/mobileVault';
import { VaultError } from '@/db/vaultSecrets';
import { QR_CATEGORIES, type QrCategory } from '@/types/models';
import type { CropRegion, GalleryDetection } from '@/utils/galleryDecode';
import { classifyQr } from '@/utils/qrClassifier';
import { qrProfilePlatform } from '@/utils/scanDestination';
import { canAttemptVaultDraft, prepareVaultDraft, type GalleryChoice, type VaultDraft } from '@/utils/vaultDraft';
import { detectVaultGalleryImage, galleryDetectionMessage, pickVaultGalleryImage, waitForGalleryForeground, type GalleryImage } from '@/utils/vaultGallery';
import { releaseVaultPickerImage } from '@/utils/vaultImageFiles';
import { canPreserveVaultImage, needsVaultProtection, safeVaultTitle, suggestedVaultCategory, VAULT_CATEGORIES } from '@/utils/vaultPolicy';
import type { WifiSecurity } from '@/utils/wifiQr';

const METHODS = { wifi: 'Wi-Fi', text: 'Text / link', gallery: 'Gallery' } as const;
const METHOD_ICONS = { wifi: 'wifi', text: 'link', gallery: 'gallery' } as const;
const WIFI_OPTIONS = [['WPA', 'WPA / WPA2'], ['WEP', 'WEP'], ['nopass', 'Open']] as const;
type Method = keyof typeof METHODS;
type Operation = 'pick' | 'decode' | 'save';

function gallerySummary(payload: string) {
  const category = suggestedVaultCategory(payload);
  if (category === 'payment') return 'Payment QR';
  if (category === 'wifi') return 'Wi-Fi QR';
  const result = classifyQr(payload);
  if (result.status !== 'VALID') return 'QR content';
  if (result.value.kind === 'VCARD') return 'Contact QR';
  return result.value.kind === 'URL' ? 'Web link QR' : 'Text QR';
}

export default function AddVaultItemScreen() {
  const db = useSQLiteContext();
  const [method, setMethod] = useState<Method>('wifi');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<QrCategory>('wifi');
  const [ssid, setSsid] = useState('');
  const [security, setSecurity] = useState<WifiSecurity>('WPA');
  const [password, setPassword] = useState('');
  const [hidden, setHidden] = useState(false);
  const [payload, setPayload] = useState('');
  const [protect, setProtect] = useState(false);
  const [choice, setChoice] = useState<GalleryChoice | null>(null);
  const [galleryImage, setGalleryImage] = useState<GalleryImage | null>(null);
  const [detection, setDetection] = useState<Exclude<GalleryDetection, { kind: 'cancelled' | 'one' }> | null>(null);
  const [cropping, setCropping] = useState(false);
  const [keepImage, setKeepImage] = useState(false);
  const [publicConfirmed, setPublicConfirmed] = useState(false);
  const [preview, setPreview] = useState(false);
  const [validate, setValidate] = useState(false);
  const [busy, setBusy] = useState<Operation | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [notice, setNotice] = useState<{ message: string; itemId?: string }>();
  const operation = useRef<Operation | null>(null);
  const ownedImage = useRef<string | undefined>(undefined);
  const generation = useRef(0);
  const saveAbort = useRef<AbortController | null>(null);
  const decodeAbort = useRef<AbortController | null>(null);
  const committed = useRef(false);
  const disablePrevention = usePreventRemove(busy === 'save' && !leaving);

  function clearFeedback() {
    setPreview(false);
    setNotice(undefined);
  }

  useFocusEffect(useCallback(() => {
    const app = AppState.addEventListener('change', (state) => {
      if (state !== 'background' || operation.current === 'pick') return;
      setPreview(false);
      setPassword('');
      setPayload('');
      setChoice(null);
      setGalleryImage(null);
      setDetection(null);
      setCropping(false);
      setKeepImage(false);
      setProtect(false);
      setPublicConfirmed(false);
      saveAbort.current?.abort();
      decodeAbort.current?.abort();
      // Let a pending file copy finish or roll back before releasing its source.
      if (operation.current !== 'save' && operation.current !== 'decode' && ownedImage.current) {
        releaseVaultPickerImage(ownedImage.current);
        ownedImage.current = undefined;
      }
    });
    return () => {
      app.remove();
      generation.current++;
      saveAbort.current?.abort();
      decodeAbort.current?.abort();
      if (operation.current !== 'save' && operation.current !== 'decode' && ownedImage.current) releaseVaultPickerImage(ownedImage.current);
      ownedImage.current = undefined;
      setBusy(null);
      setGalleryImage(null);
      setChoice(null);
      setDetection(null);
      setCropping(false);
      setKeepImage(false);
      setPublicConfirmed(false);
    };
  }, []));

  function changeMethod(next: Method) {
    setMethod(next);
    setCategory(next === 'wifi' ? 'wifi' : 'other');
    setProtect(false);
    setValidate(false);
    setPassword('');
    setPayload('');
    setChoice(null);
    setGalleryImage(null);
    setDetection(null);
    setCropping(false);
    setKeepImage(false);
    setPublicConfirmed(false);
    if (ownedImage.current) releaseVaultPickerImage(ownedImage.current);
    ownedImage.current = undefined;
    clearFeedback();
  }

  async function processGallery(picking: boolean, region?: CropRegion) {
    if (operation.current || committed.current || AppState.currentState !== 'active') return;
    const token = generation.current;
    const controller = new AbortController();
    decodeAbort.current = controller;
    operation.current = picking ? 'pick' : 'decode';
    setBusy(operation.current);
    setCropping(false);
    setValidate(false);
    clearFeedback();
    setChoice(null);
    setDetection(null);
    setKeepImage(false);
    setPublicConfirmed(false);
    setProtect(false);
    let image = galleryImage;
    try {
      if (picking) {
        if (ownedImage.current) releaseVaultPickerImage(ownedImage.current);
        ownedImage.current = undefined;
        setGalleryImage(null);
        setCategory('other');
        image = await pickVaultGalleryImage();
        if (!image || generation.current !== token || !await waitForGalleryForeground() || generation.current !== token) return;
        ownedImage.current = image.uri;
      }
      if (!image || AppState.currentState !== 'active') return;
      operation.current = 'decode';
      setBusy('decode');
      const result = await detectVaultGalleryImage(image, controller.signal, region);
      if (controller.signal.aborted || generation.current !== token || result.kind === 'cancelled') return;
      if (result.kind === 'one') {
        const suggested = suggestedVaultCategory(result.payload);
        const isProtected = needsVaultProtection(result.payload, picking || suggested !== 'other' ? suggested : category);
        if (picking || suggested !== 'other') setCategory(suggested);
        const uri = !isProtected && result.wholeImage && image.canPreserveFormat ? image.uri : undefined;
        setChoice({ kind: 'one', payload: result.payload, uri });
        if (isProtected) {
          ownedImage.current = undefined;
          setGalleryImage(null);
        } else setGalleryImage(image);
      } else {
        setDetection(result);
        setGalleryImage(image);
        if (result.kind === 'none' && !region && image.canPreserveFormat) {
          setChoice({ kind: 'none', uri: image.uri });
        }
      }
    } catch (error) {
      if (!controller.signal.aborted && generation.current === token) {
        setNotice({ message: error instanceof VaultError ? error.message : 'Couldn’t import this image.' });
      }
    } finally {
      if (image && (controller.signal.aborted || generation.current !== token || image.uri !== ownedImage.current)) {
        releaseVaultPickerImage(image.uri);
        if (ownedImage.current === image.uri) ownedImage.current = undefined;
      }
      decodeAbort.current = null;
      operation.current = null;
      if (generation.current === token) setBusy(null);
    }
  }

  function cancelDecode() {
    decodeAbort.current?.abort();
    setChoice(null);
    setDetection(null);
    setGalleryImage(null);
  }

  const mayKeepImage = Boolean(choice?.uri && !protect && canPreserveVaultImage(category, choice.payload));
  const inferredProtection = method === 'text' ? needsVaultProtection(payload, category) :
    method === 'gallery' && !!choice?.payload && needsVaultProtection(choice.payload, category);
  const imageMode = keepImage && mayKeepImage;
  const content: VaultDraft['content'] = method === 'wifi' ? {
    kind: 'wifi', network: { ssid, security, password: security === 'nopass' ? undefined : password, hidden },
  } : method === 'text' ? { kind: 'text', payload } : {
    kind: 'gallery', choice, mode: imageMode ? 'image' : 'vector', publicConfirmed,
  };
  const draft = prepareVaultDraft({ title, category, content, protected: protect });
  const fieldError = (field: string) => validate && draft.status !== 'VALID' && draft.field === field ? draft.message : undefined;
  const disabled = busy !== null;
  const submissionDisabled = disabled || !canAttemptVaultDraft(content);

  async function save() {
    if (operation.current || committed.current || AppState.currentState !== 'active') return;
    setValidate(true);
    if (draft.status !== 'VALID') return;
    const token = generation.current;
    const sourceUri = ownedImage.current;
    const controller = new AbortController();
    saveAbort.current = controller;
    operation.current = 'save';
    setBusy('save');
    setNotice(undefined);
    try {
      await createMobileVaultRepository(db).create(draft.value, controller.signal);
      committed.current = true;
      if (generation.current === token) {
        confirmCardSave();
        setLeaving(true);
        disablePrevention();
        leaveRoute('/vault');
      }
    } catch (error) {
      if (generation.current === token) setNotice(error instanceof VaultError ?
        { message: error.message, itemId: error.itemId } : { message: 'Couldn’t save this QR. Try again.' });
    } finally {
      saveAbort.current = null;
      operation.current = null;
      if (controller.signal.aborted || generation.current !== token ||
          (generation.current === token && !ownedImage.current)) {
        if (sourceUri) releaseVaultPickerImage(sourceUri);
        if (ownedImage.current === sourceUri) ownedImage.current = undefined;
      }
      if (generation.current === token) setBusy(null);
    }
  }

  return (
    <Screen keyboard>
      <View style={styles.group}>
        <QRHeading eyebrow="QR VAULT" title="Add a QR code" />
        <View style={styles.methods}>
          {(Object.keys(METHODS) as Method[]).map((type) => (
            <CardAction key={type} label={METHODS[type]} icon={METHOD_ICONS[type]} selected={method === type}
              style={styles.method} disabled={disabled} onPress={() => changeMethod(type)} />
          ))}
        </View>
        <GlassSurface variant="quiet" radius={20} style={styles.panel}>
          <Text accessibilityRole="header" style={styles.section}>Vault details</Text>
          <Field label="Title" value={title} set={(value) => { setTitle(value); clearFeedback(); }} disabled={disabled}
            error={fieldError('title')} />
          {method !== 'wifi' && (
            <>
              <Text style={styles.label}>Category</Text>
              <View style={styles.options}>
                {QR_CATEGORIES.map((item) => (
                  <GlassAction key={item} label={VAULT_CATEGORIES[item]} primary={category === item} selected={category === item}
                    disabled={disabled} onPress={() => { setCategory(item); setPublicConfirmed(false); clearFeedback(); }} />
                ))}
              </View>
            </>
          )}
        </GlassSurface>
        <GlassSurface variant="quiet" radius={20} style={styles.panel}>
          <Text accessibilityRole="header" style={styles.section}>
            {method === 'wifi' ? 'Network details' : method === 'text' ? 'QR content' : 'Import an image'}
          </Text>
          {method === 'wifi' && (
            <>
              <Field label="Network name (SSID)" value={ssid} set={(value) => { setSsid(value); clearFeedback(); }} disabled={disabled}
                error={fieldError('ssid')} />
              <Text style={styles.label}>Security</Text>
              <View style={styles.options}>
                {WIFI_OPTIONS.map(([mode, label]) => (
                  <GlassAction key={mode} label={label} selected={security === mode} primary={security === mode} disabled={disabled}
                    onPress={() => { setSecurity(mode); if (mode === 'nopass') setPassword(''); clearFeedback(); }} />
                ))}
              </View>
              {security !== 'nopass' && <Field label="Wi-Fi password" value={password} secure
                set={(value) => { setPassword(value); clearFeedback(); }} disabled={disabled} error={fieldError('password')} />}
              <GlassAction label={hidden ? 'Hidden network: On' : 'Hidden network: Off'} selected={hidden}
                onPress={() => { setHidden(!hidden); clearFeedback(); }} disabled={disabled} />
            </>
          )}
          {method === 'text' && <Field label="Text or link" value={payload} multiline
            set={(value) => { setPayload(value); clearFeedback(); }} disabled={disabled} error={fieldError('payload')} />}
          {method === 'gallery' && (
            <>
              <CardAction label={busy === 'pick' ? 'Choosing photo…' : 'Choose photo'} icon="gallery"
                onPress={() => { void processGallery(true); }} disabled={disabled} />
              {busy === 'decode' && <>
                <ActivityIndicator color={theme.colors.accent} />
                <Text style={styles.hint} accessibilityLiveRegion="polite">Checking for QR codes…</Text>
                <GlassAction label="Cancel import" onPress={cancelDecode} />
              </>}
              {!disabled && galleryImage && !inferredProtection && !protect && (
                <Image source={{ uri: galleryImage.uri }} resizeMode="contain" accessibilityLabel="Selected gallery image"
                  style={styles.image} onError={() => setNotice({ message: 'This device could not display the selected photo.' })} />
              )}
              {detection && (
                <>
                  <Text accessibilityLiveRegion="polite" style={styles.hint}>
                    {detection.kind === 'none' && mayKeepImage
                      ? 'QR not detected. Try cropping the QR area or preserving the original image.'
                      : galleryDetectionMessage(detection)}
                  </Text>
                  {galleryImage && <View style={styles.options}>
                    <GlassAction label="Crop QR" onPress={() => setCropping(true)} disabled={disabled} />
                    <GlassAction label="Retry detection" onPress={() => { void processGallery(false); }} disabled={disabled} />
                  </View>}
                </>
              )}
              {choice && (
                <>
                  {choice.payload && <Text accessibilityLiveRegion="polite" style={styles.hint}>
                    QR detected successfully. {gallerySummary(choice.payload)}.
                  </Text>}
                  <View style={styles.options}>
                    {choice.payload && <GlassAction label="Vector QR" primary={!imageMode} selected={!imageMode}
                      disabled={disabled} onPress={() => { setKeepImage(false); clearFeedback(); }} />}
                    {mayKeepImage && <GlassAction label="Preserve original image" primary={imageMode} selected={imageMode}
                      disabled={disabled} onPress={() => { setKeepImage(true); clearFeedback(); }} />}
                  </View>
                  {imageMode ? (
                    <>
                      <Text style={styles.hint}>
                        {category === 'payment'
                          ? 'Payment screenshots may contain account details. Preserve only when the entire image is public. The copy is unencrypted.'
                          : 'The original is saved unencrypted. Confirm that the whole image is public and contains no private details.'}
                      </Text>
                      <GlassAction label={publicConfirmed ? 'Entire image is public: Confirmed' : 'Confirm entire image is public'}
                        selected={publicConfirmed} disabled={disabled}
                        onPress={() => { setPublicConfirmed(!publicConfirmed); clearFeedback(); }} />
                    </>
                  ) : inferredProtection && (
                    <Text style={styles.hint}>Protected QR. The original image is discarded and the payload is saved in SecureStore.</Text>
                  )}
                </>
              )}
            </>
          )}
          {(method === 'text' || (method === 'gallery' && Boolean(choice?.payload))) && !inferredProtection && (
            <GlassAction label={protect ? 'Protect vector: On' : 'Protect vector: Off'} selected={protect} disabled={disabled}
              onPress={() => { setProtect(!protect); setPublicConfirmed(false); clearFeedback(); }} />
          )}
        </GlassSurface>
        {draft.status === 'VALID' && draft.value.isSensitive && (
          <View style={styles.security}>
            <CardIcon name="qr" color={theme.cardDeck.protectedInk} />
            <Text style={styles.securityCopy}>SecureStore protects the QR content. Keep private details out of the visible Vault title.</Text>
          </View>
        )}
        {validate && draft.status !== 'VALID' && !['title', 'ssid', 'password'].includes(draft.field ?? '') &&
          !(method === 'text' && draft.field === 'payload') && <Notice message={draft.message} />}
        {!validate && method === 'gallery' && choice?.payload && !imageMode && draft.status === 'OVER_LIMIT' &&
          <Notice message={draft.message} />}
        {notice && <Notice message={notice.message} />}
        {notice?.itemId && <GlassAction label="Open existing code" onPress={() => {
          if (notice.itemId) router.replace({ pathname: '/vault/view/[id]', params: { id: notice.itemId } });
        }} />}
        {preview && draft.status === 'VALID' && (
          <QRPresentation eyebrow="QR PREVIEW" title={draft.value.renderType === 'vector'
            ? safeVaultTitle(draft.value.title, draft.value.payload, draft.value.isSensitive === true) : draft.value.title}
            detail={VAULT_CATEGORIES[draft.value.category] + ' · ' + (draft.value.renderType === 'image' ? 'Original image' : 'Vector QR')}
            brand={draft.value.renderType === 'vector' && !draft.value.isSensitive ? qrProfilePlatform(draft.value.payload) : undefined}
            protectedTone={draft.value.isSensitive} closeLabel="Back to editor" onClose={() => setPreview(false)}
            actions={<CardAction label="Save QR" appearance="primary" disabled={disabled}
              onPress={() => { setPreview(false); void save(); }} />}>
            {draft.value.renderType === 'image' ? <Image source={{ uri: draft.value.sourceUri }} resizeMode="contain"
              accessibilityLabel="Public original image preview" style={styles.image}
              onError={() => { setPreview(false); setNotice({ message: 'Couldn’t display this image. Choose another photo.' }); }} /> :
              draft.value.isSensitive ? <GlassSurface variant="quiet" style={styles.withheld}>
                <QRBadge locked />
                <Text style={styles.securityCopy}>Save this code to the Vault, then authenticate to reveal it.</Text>
              </GlassSurface> : <VectorQr value={draft.value.payload} label="QR preview" />}
          </QRPresentation>
        )}
        <View style={styles.footer}>
          <CardAction label="Preview" icon="qr" disabled={submissionDisabled}
            onPress={() => { setValidate(true); if (draft.status === 'VALID') setPreview(true); }} />
          <CardAction label={busy === 'save' ? 'Saving…' : 'Save QR'} appearance="primary"
            disabled={submissionDisabled} onPress={() => { void save(); }} />
        </View>
      </View>
      {cropping && galleryImage && <GalleryCrop source={galleryImage} onCancel={() => setCropping(false)}
        onApply={(region) => { void processGallery(false, region); }} />}
    </Screen>
  );
}

function Field({ label, value, set, disabled, error, secure, multiline }: {
  label: string; value: string; set: (value: string) => void; disabled: boolean;
  error?: string; secure?: boolean; multiline?: boolean;
}) {
  const [focus, setFocus] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput accessibilityLabel={label} value={value} onChangeText={set} editable={!disabled}
        secureTextEntry={secure} multiline={multiline} autoCapitalize="none" autoCorrect={false}
        keyboardAppearance="dark" onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} maxLength={2048}
        style={[styles.input, focus && styles.focus, error && styles.invalid]} />
      {error && <Notice message={error} />}
    </View>
  );
}

function Notice({ message }: { message: string }) {
  return <Text accessibilityLiveRegion="polite" style={styles.error}>{message}</Text>;
}

const styles = StyleSheet.create({
  group: { gap: theme.spacing.md },
  methods: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs },
  method: { flexGrow: 1, flexBasis: 76 },
  panel: { gap: theme.spacing.compact, padding: theme.spacing.md },
  section: { ...theme.typography.heading, color: theme.colors.text },
  footer: { gap: theme.spacing.sm },
  security: { backgroundColor: theme.cardDeck.protectedSurface, borderColor: theme.cardDeck.protectedStroke, borderWidth: 1,
    borderRadius: 15, padding: theme.spacing.compact, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm },
  securityCopy: { ...theme.typography.secondary, color: theme.cardDeck.protectedInk, flexShrink: 1 },
  withheld: { padding: theme.spacing.lg, gap: theme.spacing.md, alignItems: 'center' },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs },
  field: { gap: theme.spacing.xs },
  label: { ...theme.typography.body, color: theme.colors.text },
  hint: { ...theme.typography.secondary, color: theme.colors.textMuted },
  error: { ...theme.typography.secondary, color: theme.colors.error },
  input: {
    ...theme.typography.body, backgroundColor: theme.colors.background, color: theme.colors.text,
    borderRadius: theme.radius.md, minHeight: theme.control.inputHeight, padding: theme.control.inputPadding,
    borderWidth: theme.border.width, borderColor: theme.colors.border,
  },
  focus: { borderColor: theme.colors.focus },
  invalid: { borderColor: theme.colors.error },
  image: { width: '100%', height: 240, backgroundColor: theme.colors.qrSurface },
});
