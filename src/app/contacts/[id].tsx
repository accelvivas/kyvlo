import { router, Stack, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import { Screen } from '@/components/common/Screen';
import { ScreenState } from '@/components/common/ScreenState';
import { ContactDetail } from '@/components/contacts/ContactDetail';
import { ContactEditor } from '@/components/contacts/ContactEditor';
import { theme } from '@/constants/theme';
import { createContactsRepository, type ContactsRepository } from '@/db/contactsRepo';
import { useRouteData } from '@/hooks/useRouteData';
import type { SavedContact } from '@/types/models';
import { confirmCardSave } from '@/utils/cardHaptics';
import { routeId } from '@/utils/routeId';

function leaveDirectoryRecord() {
  if (router.canGoBack()) router.back();
  else router.replace('/contacts');
}

export default function ContactDetailScreen() {
  const { id: param } = useLocalSearchParams<{ id: string }>();
  const id = routeId(param);
  const db = useSQLiteContext();
  const repo = useMemo(() => createContactsRepository(db), [db]);
  if (!id) return <MissingContact />;
  return <ContactRecord key={id} id={id} repo={repo} />;
}

function MissingContact() {
  return <Screen><ScreenState kind="error" title="Contact not found" detail="This contact may have been deleted."
    action={{ label: 'Back to Contacts', onPress: leaveDirectoryRecord }} /></Screen>;
}

function ContactRecord({ id, repo }: { id: string; repo: ContactsRepository }) {
  const isNew = id === 'new';
  const load = useCallback(() => isNew ? Promise.resolve(null) : repo.get(id), [id, isNew, repo]);
  const { result, retry, updateReady } = useRouteData(load);
  const [editing, setEditing] = useState(isNew);
  const [draft, setDraft] = useState({ dirty: false, busy: false });
  const [deleted, setDeleted] = useState(false);
  const [failure, setFailure] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const pendingDelete = useRef(false);
  const prompting = useRef(false);
  const disablePrevention = usePreventRemove(!deleted && (draft.dirty || draft.busy || deleting), ({ repeat }) => {
    if (draft.busy || pendingDelete.current) return;
    confirmDiscard(repeat);
  });

  function confirmDiscard(discard: () => void) {
    if (prompting.current) return;
    prompting.current = true;
    Alert.alert('Discard changes?', 'Your changes to this contact haven’t been saved.', [
      { text: 'Keep editing', style: 'cancel', onPress: () => { prompting.current = false; } },
      { text: 'Discard', style: 'destructive', onPress: () => {
        prompting.current = false;
        setDraft({ dirty: false, busy: false });
        disablePrevention();
        discard();
      } },
    ], { cancelable: true, onDismiss: () => { prompting.current = false; } });
  }

  function cancel() {
    if (isNew) leaveDirectoryRecord();
    else if (draft.dirty) confirmDiscard(() => setEditing(false));
    else setEditing(false);
  }

  function saved(contact: SavedContact) {
    setDraft({ dirty: false, busy: false });
    confirmCardSave();
    if (isNew) {
      disablePrevention();
      router.replace({ pathname: '/contacts/[id]', params: { id: contact.id } });
    } else {
      updateReady(() => contact);
      setEditing(false);
    }
  }

  async function remove() {
    if (pendingDelete.current) return;
    pendingDelete.current = true;
    setDeleting(true);
    setFailure(false);
    try {
      await repo.delete(id);
      setDeleted(true);
      disablePrevention();
      leaveDirectoryRecord();
    } catch {
      setFailure(true);
    } finally {
      pendingDelete.current = false;
      setDeleting(false);
    }
  }

  function confirmDelete() {
    Alert.alert('Delete this contact?', 'This removes the contact from your Kyvlo wallet.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete contact', style: 'destructive', onPress: () => { void remove(); } },
    ]);
  }

  if (!isNew && (deleted || (result.status === 'ready' && !result.value))) return <MissingContact />;
  if (!isNew && result.status !== 'ready') {
    return <Screen>{result.status === 'loading' ? <ScreenState kind="loading" title="Loading contact" /> :
      <ScreenState kind="error" title="Couldn’t load contact" detail="Try reading local storage again."
        action={{ label: 'Try again', onPress: retry }} />}</Screen>;
  }
  const contact = result.status === 'ready' ? result.value : null;

  return (
    <Screen keyboard={editing}>
      <Stack.Screen options={{ title: isNew ? 'Add contact' : editing ? 'Edit contact' : 'Contact' }} />
      {editing ? (
        <ContactEditor initial={contact ?? { fullName: '' }} onDraftState={setDraft} onCancel={cancel}
          save={(input, allowDuplicate) => isNew ? repo.create(input, allowDuplicate) : repo.update(id, input)}
          onSaved={saved} />
      ) : contact && (
        <View style={styles.detail}>
          <ContactDetail contact={contact} onEdit={() => { setFailure(false); setEditing(true); }}
            onDelete={confirmDelete} deleting={deleting} />
          {failure && <ScreenState kind="error" title="Couldn’t delete contact" detail="The contact is still in your wallet."
            action={{ label: 'Try again', onPress: confirmDelete }} />}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({ detail: { gap: theme.spacing.md } });
