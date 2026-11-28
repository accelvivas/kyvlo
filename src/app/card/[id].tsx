import { useLocalSearchParams, usePreventRemove } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View, type KeyboardTypeOptions } from 'react-native';

import { BrandLogo } from '@/components/common/BrandLogo';
import { GlassAction } from '@/components/common/GlassAction';
import { leaveRoute } from '@/components/common/RecordShell';
import { Screen } from '@/components/common/Screen';
import { ScreenState } from '@/components/common/ScreenState';
import type { SocialPreset } from '@/constants/socials';
import { theme } from '@/constants/theme';
import { createCardsRepository } from '@/db/cardsRepo';
import { useRouteData } from '@/hooks/useRouteData';
import type { MyCard, Persona, UpdateCardInput } from '@/types/models';
import { makeCardDraft, PERSONA_DETAILS, SOCIAL_LABELS, validateCardDraft, type CardField } from '@/utils/cardIdentity';
import { confirmCardSave } from '@/utils/cardHaptics';
import { routeId } from '@/utils/routeId';

export default function CardDetailScreen() {
  const id = routeId(useLocalSearchParams<{ id?: string | string[] }>().id);
  return id ? <EditRecord key={id} id={id} /> : <MissingCard />;
}

function EditRecord({ id }: { id: string }) {
  const db = useSQLiteContext();
  const load = useCallback(() => createCardsRepository(db).getById(id), [db, id]);
  const { result, retry } = useRouteData(load);
  if (result.status === 'ready') {
    return result.value ? <CardEditor key={id} card={result.value}
      save={(input) => createCardsRepository(db).update(id, input)} /> : <MissingCard />;
  }
  return <Screen>{result.status === 'loading' ? <ScreenState kind="loading" title="Opening card" /> :
    <ScreenState kind="error" title="Couldn’t open this card" detail="Try reading from local storage again."
      action={{ label: 'Try again', onPress: retry }} />}</Screen>;
}

function MissingCard() {
  return <Screen><ScreenState kind="error" title="Card not found" detail="This card is unavailable on this device."
    action={{ label: 'Go back', onPress: () => leaveRoute('/') }} /></Screen>;
}

type Field = { key: CardField; label: string; keyboard?: KeyboardTypeOptions; brand?: SocialPreset };

function identityFields(persona: Persona): Field[] {
  const fields: Field[] = [{ key: 'name', label: PERSONA_DETAILS[persona].name }];
  if (persona === 'professional') fields.push({ key: 'subtitle', label: 'Role or headline' });
  if (persona !== 'gaming') fields.push({ key: 'phone', label: 'Phone', keyboard: 'phone-pad' });
  if (persona === 'professional') fields.push(
    { key: 'email', label: 'Email', keyboard: 'email-address' },
    { key: 'portfolio', label: 'Portfolio URL', keyboard: 'url' },
  );
  return fields;
}

function socialFields(persona: Persona): Field[] {
  return PERSONA_DETAILS[persona].socials.flatMap((platform): Field[] => platform === 'discord' ? [
    { key: 'discord', label: 'Discord username', brand: platform },
    { key: 'discordId', label: 'Discord user ID', keyboard: 'number-pad' },
  ] : [{ key: platform, label: SOCIAL_LABELS[platform] + ' handle', brand: platform }]);
}

function CardEditor({ card, save }: { card: MyCard; save: (input: UpdateCardInput) => Promise<MyCard> }) {
  const [initial] = useState(() => makeCardDraft(card));
  const [draft, setDraft] = useState(initial);
  const [touched, setTouched] = useState<Partial<Record<CardField, boolean>>>({});
  const [focused, setFocused] = useState<CardField | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const busy = useRef(false);
  const discardPrompt = useRef(false);
  const dirty = Object.keys({ ...initial, ...draft }).some((key) => draft[key as CardField] !== initial[key as CardField]);
  const { errors, previews, update } = validateCardDraft(card, draft);

  const disablePrevention = usePreventRemove(!leaving && (saving || dirty), ({ repeat }) => {
    if (busy.current || discardPrompt.current) return;
    discardPrompt.current = true;
    Alert.alert('Discard changes?', 'Changes to this card haven’t been saved.', [
      { text: 'Keep editing', style: 'cancel', onPress: () => { discardPrompt.current = false; } },
      { text: 'Discard', style: 'destructive', onPress: () => {
        discardPrompt.current = false;
        setLeaving(true);
        repeat();
      } },
    ], { cancelable: true, onDismiss: () => { discardPrompt.current = false; } });
  });

  async function saveDraft() {
    if (busy.current) return;
    setSubmitted(true);
    setFailure(false);
    if (Object.keys(errors).length) return;
    busy.current = true;
    setSaving(true);
    try {
      await save(update);
      setLeaving(true);
      disablePrevention();
      confirmCardSave();
      leaveRoute('/');
    } catch {
      setFailure(true);
      setSaving(false);
      busy.current = false;
    }
  }

  function renderField({ key, label, keyboard, brand }: Field) {
    const error = submitted || touched[key] ? errors[key] : undefined;
    const naturalText = key === 'name' || key === 'subtitle';
    return (
      <View key={key} style={styles.field}>
        <View style={styles.labelRow}>
          {brand && <BrandLogo brand={brand} placement="editor" framed={false} fallback="social" />}
          <Text style={styles.label}>{label}{key === 'name' ? ' · Required' : ''}</Text>
        </View>
        <TextInput
          accessibilityLabel={label + (key === 'name' ? ', required' : '')}
          editable={!saving}
          value={draft[key] ?? ''}
          onChangeText={(value) => setDraft((current) => ({ ...current, [key]: value }))}
          onFocus={() => setFocused(key)}
          onBlur={() => { setFocused(null); setTouched((current) => ({ ...current, [key]: true })); }}
          autoCapitalize={naturalText ? 'sentences' : 'none'}
          autoCorrect={naturalText}
          keyboardType={keyboard}
          keyboardAppearance="dark"
          selectionColor={theme.colors.accent}
          maxLength={2048}
          style={[styles.input, focused === key && styles.focused, error && styles.invalid]}
        />
        {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text> : previews[key] && (
          <Text style={styles.hint}>{previews[key]}</Text>
        )}
      </View>
    );
  }

  return (
    <Screen keyboard title={PERSONA_DETAILS[card.persona].label} description="Include only details you want to share.">
      <View style={styles.group}>{identityFields(card.persona).map(renderField)}</View>
      <View style={styles.group}>
        <Text accessibilityRole="header" style={styles.heading}>Social handles</Text>
        <Text style={styles.hint}>Enter handles without profile URLs. Social fields are optional.</Text>
        {socialFields(card.persona).map(renderField)}
      </View>
      {submitted && Object.keys(errors).length > 0 && (
        <Text accessibilityLiveRegion="polite" style={styles.error}>Review the marked fields before saving.</Text>
      )}
      {failure && <ScreenState kind="error" title="Couldn’t save this card" detail="Your draft is still here. Try Save again." />}
      <View style={styles.actions}>
        <GlassAction label="Cancel" disabled={saving} onPress={() => leaveRoute('/')} />
        <GlassAction label={saving ? 'Saving…' : 'Save card'} disabled={saving} primary onPress={() => { void saveDraft(); }} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: theme.spacing.md, marginTop: theme.spacing.lg, marginBottom: theme.spacing.md },
  heading: { ...theme.typography.heading, color: theme.colors.text },
  field: { gap: theme.spacing.xs },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm },
  label: { ...theme.typography.secondary, color: theme.colors.text, flexShrink: 1 },
  hint: { ...theme.typography.secondary, color: theme.colors.textMuted },
  error: { ...theme.typography.secondary, color: theme.colors.error },
  input: {
    ...theme.typography.body, color: theme.colors.text, backgroundColor: theme.colors.surface,
    borderRadius: theme.radius.md, borderWidth: theme.border.width, borderColor: theme.colors.border,
    minHeight: theme.control.inputHeight, padding: theme.control.inputPadding,
  },
  focused: { borderColor: theme.colors.focus },
  invalid: { borderColor: theme.colors.error },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm, marginTop: theme.spacing.md },
});
