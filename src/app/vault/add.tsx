import { router, useFocusEffect, usePreventRemove } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useRef, useState } from 'react';
import { AppState, Image, StyleSheet, Text, TextInput, View } from 'react-native';

import { GlassAction } from '@/components/common/GlassAction';
import { leaveRoute } from '@/components/common/RecordShell';
import { Screen } from '@/components/common/Screen';
import { VectorQr } from '@/components/common/VectorQr';
import { theme } from '@/constants/theme';
import { createMobileVaultRepository } from '@/db/mobileVault';
import { VaultError } from '@/db/vaultSecrets';
import { QR_CATEGORIES, type QrCategory } from '@/types/models';
import { prepareVaultDraft, type GalleryChoice, type VaultDraft } from '@/utils/vaultDraft';
import { pickVaultGalleryImage } from '@/utils/vaultGallery';
import { releaseVaultPickerImage } from '@/utils/vaultImageFiles';
import { canPreserveVaultImage, needsVaultProtection, suggestedVaultCategory, VAULT_CATEGORIES } from '@/utils/vaultPolicy';
import type { WifiSecurity } from '@/utils/wifiQr';

const METHODS = { wifi: 'Wi-Fi', text: 'Text / link', gallery: 'Gallery' } as const;
const WIFI_OPTIONS = [['WPA', 'WPA / WPA2'], ['WEP', 'WEP'], ['nopass', 'Open']] as const;
type Method = keyof typeof METHODS;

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
  const [keepImage, setKeepImage] = useState(false);
  const [publicConfirmed, setPublicConfirmed] = useState(false);
  const [preview, setPreview] = useState(false);
  const [validate, setValidate] = useState(false);
  const [busy, setBusy] = useState<'pick' | 'save' | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [notice, setNotice] = useState<{ message: string; itemId?: string }>();
  const operation = useRef<'pick' | 'save' | null>(null);
  const ownedImage = useRef<string | undefined>(undefined);
  const generation = useRef(0);
  const saveAbort = useRef<AbortController | null>(null);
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
      setPublicConfirmed(false);
      saveAbort.current?.abort();
      // Let a pending file copy finish or roll back before releasing its source.
      if (operation.current !== 'save' && ownedImage.current) {
        releaseVaultPickerImage(ownedImage.current);
        ownedImage.current = undefined;
      }
    });
    return () => {
      app.remove();
      generation.current++;
      saveAbort.current?.abort();
      if (operation.current !== 'save' && ownedImage.current) releaseVaultPickerImage(ownedImage.current);
      ownedImage.current = undefined;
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
    setKeepImage(false);
    setPublicConfirmed(false);
    if (ownedImage.current) releaseVaultPickerImage(ownedImage.current);
    ownedImage.current = undefined;
    clearFeedback();
  }

  async function pick() {
    if (operation.current) return;
    const token = generation.current;
    operation.current = 'pick';
    setBusy('pick');
    clearFeedback();
    try {
      const result = await pickVaultGalleryImage();
      if (generation.current !== token) {
        if (result.kind === 'ready' && result.choice.uri) releaseVaultPickerImage(result.choice.uri);
        return;
      }
      if (result.kind === 'cancelled') return;
      if (ownedImage.current) releaseVaultPickerImage(ownedImage.current);
      ownedImage.current = undefined;
      setChoice(null);
      setKeepImage(false);
      setPublicConfirmed(false);
      if (result.kind === 'multiple') {
        setNotice({ message: 'This image contains multiple QR codes. Choose an image with one code.' });
        return;
      }
      ownedImage.current = result.choice.uri;
      setChoice(result.choice);
      setCategory(suggestedVaultCategory(result.choice.payload));
      setKeepImage(result.choice.kind === 'none');
    } catch (error) {
      if (generation.current === token) setNotice({ message: error instanceof VaultError ? error.message : 'Couldn’t import this image.' });
    } finally {
      operation.current = null;
      if (generation.current === token) setBusy(null);
    }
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

  async function save() {
    if (operation.current) return;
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
      if (generation.current === token) {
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
    <Screen keyboard title="Add to QR Vault">
      <View style={styles.group}>
        <View style={styles.options}>
          {(Object.keys(METHODS) as Method[]).map((type) => (
            <GlassAction key={type} label={METHODS[type]} primary={method === type} selected={method === type}
              disabled={disabled} onPress={() => changeMethod(type)} />
          ))}
        </View>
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
            <GlassAction label={busy === 'pick' ? 'Reading image…' : 'Choose photo'} onPress={() => { void pick(); }} disabled={disabled} />
            <Text style={styles.hint}>Vector makes a crisp QR from decoded content. Preserve image keeps the picker’s framing and stores an unencrypted copy.</Text>
            {choice && (
              <>
                <Text style={styles.hint}>{choice.kind === 'one' ? 'One QR found.' : 'No QR decoded. Try a clearer image or preserve a public original if eligible.'}</Text>
                <View style={styles.options}>
                  {choice.payload && <GlassAction label="Vector QR" primary={!imageMode} selected={!imageMode}
                    disabled={disabled} onPress={() => { setKeepImage(false); clearFeedback(); }} />}
                  {mayKeepImage && <GlassAction label="Preserve image" primary={imageMode} selected={imageMode}
                    disabled={disabled} onPress={() => { setKeepImage(true); clearFeedback(); }} />}
                </View>
                {imageMode ? (
                  <GlassAction label={publicConfirmed ? 'Entire image is public: Confirmed' : 'Confirm entire image is public'}
                    selected={publicConfirmed} disabled={disabled}
                    onPress={() => { setPublicConfirmed(!publicConfirmed); clearFeedback(); }} />
                ) : !mayKeepImage && (
                  <Text style={styles.hint}>Store as a protected vector if safely decoded, or do not save. Private payment or Wi-Fi screenshots cannot be preserved.</Text>
                )}
              </>
            )}
          </>
        )}
        {method !== 'wifi' && !inferredProtection && (
          <GlassAction label={protect ? 'Protect vector: On' : 'Protect vector: Off'} selected={protect} disabled={disabled}
            onPress={() => { setProtect(!protect); setPublicConfirmed(false); clearFeedback(); }} />
        )}
        {draft.status === 'VALID' && draft.value.isSensitive && (
          <Text style={styles.hint}>Protected QR. SecureStore holds the payload and the vault shows a generic title.</Text>
        )}
        {validate && draft.status !== 'VALID' && !['title', 'ssid', 'password'].includes(draft.field ?? '') &&
          !(method === 'text' && draft.field === 'payload') && <Notice message={draft.message} />}
        {notice && <Notice message={notice.message} />}
        {notice?.itemId && <GlassAction label="Open existing code" onPress={() => {
          if (notice.itemId) router.replace({ pathname: '/vault/view/[id]', params: { id: notice.itemId } });
        }} />}
        {preview && draft.status === 'VALID' && (draft.value.renderType === 'image' ? (
          <Image source={{ uri: draft.value.sourceUri }} resizeMode="contain" accessibilityLabel="Public original image preview"
            style={styles.image} onError={() => { setPreview(false); setNotice({ message: 'Couldn’t display this image. Choose another photo.' }); }} />
        ) : draft.value.isSensitive ? <Text style={styles.hint}>Protected preview withheld. The public list will show a lock state only.</Text> :
          <VectorQr value={draft.value.payload} label="QR preview" />)}
        <View style={styles.options}>
          <GlassAction label="Preview" disabled={disabled} onPress={() => { setValidate(true); setPreview(true); }} />
          <GlassAction label={busy === 'save' ? 'Saving…' : 'Save QR'} primary disabled={disabled} onPress={() => { void save(); }} />
        </View>
      </View>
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
  group: { marginTop: theme.spacing.md, gap: theme.spacing.compact },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs },
  field: { gap: theme.spacing.xs },
  label: { ...theme.typography.body, color: theme.colors.text },
  hint: { ...theme.typography.secondary, color: theme.colors.textMuted },
  error: { ...theme.typography.secondary, color: theme.colors.error },
  input: {
    ...theme.typography.body, backgroundColor: theme.colors.surface, color: theme.colors.text,
    borderRadius: theme.radius.md, minHeight: theme.control.inputHeight, padding: theme.control.inputPadding,
    borderWidth: theme.border.width, borderColor: theme.colors.border,
  },
  focus: { borderColor: theme.colors.focus },
  invalid: { borderColor: theme.colors.error },
  image: { width: '100%', height: 240, backgroundColor: theme.colors.qrSurface },
});
