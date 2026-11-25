import { useRef, useState, type ComponentRef } from 'react';
import { StyleSheet, Text, TextInput, View, type KeyboardTypeOptions } from 'react-native';

import { GlassAction } from '@/components/common/GlassAction';
import { theme } from '@/constants/theme';
import { ContactDuplicateError } from '@/db/contactsRepo';
import { CONTACT_FILTER_TAGS, type CreateContactInput, type SavedContact } from '@/types/models';
import { contactDraft, CONTACT_SOCIALS, validateContact, type ContactErrors } from '@/utils/contactWallet';
import { scanDisplayText } from '@/utils/scanSession';

type Field = keyof ContactErrors;
const mainFields: { key: Field; label: string; keyboard?: KeyboardTypeOptions }[] = [
  { key: 'fullName', label: 'Full name' }, { key: 'subtitle', label: 'Role' },
  { key: 'phone', label: 'Phone', keyboard: 'phone-pad' },
  { key: 'email', label: 'Email', keyboard: 'email-address' },
  { key: 'primaryUrl', label: 'Website', keyboard: 'url' },
];
const socialFields = CONTACT_SOCIALS.map(([key, label]) => ({ key, label: label + ' handle' }));

export function ContactEditor({ initial, save, onSaved, onCancel, onDraftState, isCurrent }: {
  initial: CreateContactInput;
  save: (input: CreateContactInput, allowDuplicate: boolean) => Promise<SavedContact>;
  onSaved: (saved: SavedContact) => void;
  onCancel?: () => void;
  onDraftState?: (state: { dirty: boolean; busy: boolean }) => void;
  isCurrent?: () => boolean;
}) {
  const [original] = useState(() => contactDraft(initial));
  const [draft, setDraft] = useState(original);
  const [focus, setFocus] = useState<Field>();
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [working, setWorking] = useState(false);
  const [duplicate, setDuplicate] = useState(false);
  const [failure, setFailure] = useState(false);
  const [showSocials, setShowSocials] = useState(() => Boolean(initial.socials?.length));
  const pending = useRef(false);
  const committed = useRef(false);
  const inputs = useRef<Partial<Record<Field, ComponentRef<typeof TextInput> | null>>>({});
  const { errors, input } = validateContact(draft, initial);
  const extra = initial.vcardDetails;
  const tags = initial.categoryTag === 'Other' ? [...CONTACT_FILTER_TAGS, 'Other'] as const : CONTACT_FILTER_TAGS;

  function change(next: typeof draft) {
    if (pending.current || committed.current) return;
    setDraft(next);
    setDuplicate(false);
    setFailure(false);
    onDraftState?.({ dirty: JSON.stringify(next) !== JSON.stringify(original), busy: false });
  }

  async function submit(allowDuplicate = false) {
    if (pending.current || committed.current || isCurrent?.() === false) return;
    setSubmitted(true);
    const firstError = Object.keys(errors)[0] as Field | undefined;
    if (firstError) {
      if (Object.hasOwn(draft.handles, firstError) || firstError === 'discordId') setShowSocials(true);
      inputs.current[firstError]?.focus();
      return;
    }
    pending.current = true;
    setWorking(true);
    setFailure(false);
    const dirty = JSON.stringify(draft) !== JSON.stringify(original);
    onDraftState?.({ dirty, busy: true });
    try {
      const saved = await save(input, allowDuplicate);
      committed.current = true;
      if (isCurrent?.() !== false) onSaved(saved);
    } catch (error) {
      if (isCurrent?.() === false) return;
      setDuplicate(error instanceof ContactDuplicateError);
      setFailure(!(error instanceof ContactDuplicateError));
      onDraftState?.({ dirty, busy: false });
    } finally {
      pending.current = false;
      if (isCurrent?.() !== false) setWorking(false);
    }
  }

  function field(key: Field, label: string, keyboard?: KeyboardTypeOptions) {
    const multiline = key === 'note';
    const error = submitted || touched[key] ? errors[key] : undefined;
    return (
      <View key={key} style={styles.field}>
        <Text style={styles.label}>{label}{key === 'fullName' ? ' *' : ''}</Text>
        <TextInput ref={(ref) => { inputs.current[key] = ref; }} accessibilityLabel={label}
          accessibilityHint={error} keyboardAppearance="dark" keyboardType={keyboard}
          autoCapitalize={key === 'fullName' || key === 'subtitle' || multiline ? 'sentences' : 'none'}
          autoCorrect={multiline} multiline={multiline} editable={!working}
          scrollEnabled={!multiline} maxLength={4096} selectionColor={theme.colors.accent}
          onFocus={() => setFocus(key)} onBlur={() => {
            setFocus(undefined);
            setTouched((previous) => ({ ...previous, [key]: true }));
          }}
          value={key in draft ? draft[key as keyof Omit<typeof draft, 'tag' | 'handles'>] : draft.handles[key as keyof typeof draft.handles] ?? ''}
          onChangeText={(value) => change(key in draft
            ? { ...draft, [key]: value } : { ...draft, handles: { ...draft.handles, [key]: value } })}
          style={[styles.input, multiline && styles.note, error && styles.invalid, focus === key && styles.focus]} />
        {error && <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>}
      </View>
    );
  }

  return (
    <View style={styles.form}>
      {mainFields.map(({ key, label, keyboard }) => field(key, label, keyboard))}
      <Text accessibilityRole="header" style={styles.heading}>Relationship</Text>
      <View style={styles.actions}>
        {tags.map((tag) => <GlassAction key={tag} label={tag} selected={draft.tag === tag} primary={draft.tag === tag}
          disabled={working} onPress={() => change({ ...draft, tag })} />)}
      </View>
      {field('note', 'Context note')}
      <View style={styles.actions}>
        <GlassAction label={showSocials ? 'Hide social handles' : 'Edit social handles'} selected={showSocials}
          onPress={() => setShowSocials(!showSocials)} />
      </View>
      {showSocials && <>
        {socialFields.map(({ key, label }) => field(key, label))}
        {field('discordId', 'Discord numeric user ID', 'number-pad')}
      </>}
      {extra && Boolean(extra.phones?.length || extra.emails?.length || extra.urls?.length) && (
        <View style={styles.field}>
          <Text accessibilityRole="header" style={styles.heading}>Additional vCard details</Text>
          {[...(extra.phones ?? []), ...(extra.emails ?? []), ...(extra.urls ?? [])].map((value, index) => (
            <Text key={index} style={styles.label}>{scanDisplayText(value)}</Text>
          ))}
        </View>
      )}
      {submitted && Object.keys(errors).length > 0 && <Text accessibilityLiveRegion="polite" style={styles.error}>Check the highlighted fields.</Text>}
      {failure && <Text accessibilityLiveRegion="polite" style={styles.error}>Couldn’t save this contact. Your draft is still here.</Text>}
      {duplicate && <Text accessibilityLiveRegion="polite" style={styles.label}>
        A similar contact is already in your wallet. Save as a separate contact only if you want to keep both.
      </Text>}
      <View style={styles.actions}>
        <GlassAction label={working ? 'Saving…' : duplicate ? 'Keep both contacts' : 'Save contact'} primary disabled={working}
          onPress={() => { void submit(duplicate); }} />
        {onCancel && <GlassAction label="Cancel" disabled={working} onPress={onCancel} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: theme.spacing.md },
  field: { gap: theme.spacing.xs },
  heading: { ...theme.typography.heading, color: theme.colors.text },
  label: { ...theme.typography.secondary, color: theme.colors.textMuted },
  input: {
    ...theme.typography.body, color: theme.colors.text, backgroundColor: theme.colors.surface,
    borderWidth: theme.border.width, borderColor: theme.colors.border, borderRadius: theme.radius.md,
    minHeight: theme.control.inputHeight, padding: theme.control.inputPadding,
  },
  note: { minHeight: theme.control.inputHeight * 2, textAlignVertical: 'top' },
  focus: { borderColor: theme.colors.focus },
  invalid: { borderColor: theme.colors.error },
  error: { ...theme.typography.secondary, color: theme.colors.error },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs },
});
