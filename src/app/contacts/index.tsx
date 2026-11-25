import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { StyleSheet, TextInput } from 'react-native';

import { DirectoryRow } from '@/components/common/DirectoryRow';
import { Screen } from '@/components/common/Screen';
import { ScreenState } from '@/components/common/ScreenState';
import { theme } from '@/constants/theme';
import { createContactsRepository } from '@/db/contactsRepo';
import { useRouteData } from '@/hooks/useRouteData';

export default function ContactsScreen() {
  const db = useSQLiteContext();
  const load = useCallback(async () => (await createContactsRepository(db).list())
    .map(({ id, fullName, categoryTag }) => ({ id, fullName, categoryTag })), [db]);
  const { result, retry } = useRouteData(load);
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const search = query.trim().toLowerCase();
  const matches = result.status === 'ready'
    ? result.value.filter((contact) => contact.fullName.toLowerCase().includes(search))
    : [];

  return (
    <Screen keyboard>
      <TextInput accessibilityLabel="Find by name" placeholder="Find by name" value={query} onChangeText={setQuery}
        returnKeyType="search" autoCorrect={false} maxLength={256} keyboardAppearance="dark"
        placeholderTextColor={theme.colors.textMuted} selectionColor={theme.colors.accent}
        onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
        style={[styles.search, focused && styles.focused]} />
      {result.status === 'loading' && <ScreenState kind="loading" title="Loading contacts" />}
      {result.status === 'error' && <ScreenState kind="error" title="Couldn’t load contacts" detail="Try reading local storage again."
        action={{ label: 'Try again', onPress: retry }} />}
      {result.status === 'ready' && (matches.length ? matches.map((contact) => (
        <DirectoryRow key={contact.id} title={contact.fullName || 'Unnamed contact'} detail={contact.categoryTag}
          onPress={() => router.push({ pathname: '/contacts/[id]', params: { id: contact.id } })} />
      )) : result.value.length > 0 ? (
        <ScreenState kind="empty" title="No matching names" detail="Try a shorter name."
          action={{ label: 'Clear search', onPress: () => setQuery('') }} />
      ) : (
        <ScreenState kind="empty" title="No saved contacts" detail="Contacts you save will appear in this directory." />
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  search: {
    ...theme.typography.body, color: theme.colors.text, backgroundColor: theme.colors.surface,
    borderColor: theme.colors.border, borderWidth: theme.border.width, borderRadius: theme.radius.md,
    minHeight: theme.control.inputHeight, padding: theme.control.inputPadding, marginBottom: theme.spacing.sm,
  },
  focused: { borderColor: theme.colors.focus },
});
