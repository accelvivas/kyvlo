import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useDeferredValue, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DirectoryRow } from '@/components/common/DirectoryRow';
import { GlassAction } from '@/components/common/GlassAction';
import { ScreenState } from '@/components/common/ScreenState';
import { theme } from '@/constants/theme';
import { createContactsRepository } from '@/db/contactsRepo';
import { useRouteData } from '@/hooks/useRouteData';
import { CONTACT_FILTER_TAGS, type RelationshipTag } from '@/types/models';
import { contactInitials } from '@/utils/contactWallet';
import { scanDisplayText } from '@/utils/scanSession';

const tags = [undefined, ...CONTACT_FILTER_TAGS];
const addContact = () => router.push({ pathname: '/contacts/[id]', params: { id: 'new' } });

export default function ContactsScreen() {
  const db = useSQLiteContext();
  const [query, setQuery] = useState('');
  const [tag, setTag] = useState<RelationshipTag>();
  const [focused, setFocused] = useState(false);
  const search = useDeferredValue(query.trim());
  const load = useCallback(async () => ({
    search, tag, contacts: await createContactsRepository(db).directory(search, tag),
  }), [db, search, tag]);
  const { result, retry } = useRouteData(load);
  const contacts = result.status === 'ready' && result.value.search === search && result.value.tag === tag
    ? result.value.contacts : undefined;
  const filtered = Boolean(query.trim() || tag);
  const reset = () => { setQuery(''); setTag(undefined); };

  return (
    <SafeAreaView style={styles.background} edges={['bottom', 'left', 'right']}>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <FlatList
          data={contacts ?? []}
          keyExtractor={({ id }) => id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          contentContainerStyle={styles.content}
          ListHeaderComponent={
            <View style={styles.header}>
              <TextInput accessibilityLabel="Search contacts" placeholder="Search names, handles, tags or notes"
                value={query} onChangeText={setQuery} returnKeyType="search" autoCorrect={false} maxLength={256}
                keyboardAppearance="dark" placeholderTextColor={theme.colors.textMuted} selectionColor={theme.colors.accent}
                onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
                style={[styles.search, focused && styles.focused]} />
              <View style={styles.actions}>
                {tags.map((value) => <GlassAction key={value ?? 'all'} label={value ?? 'All'} selected={tag === value}
                  primary={tag === value} onPress={() => setTag(value)} />)}
              </View>
              <View style={styles.actions}>
                <GlassAction label="Add contact" primary onPress={addContact} />
                {filtered && <GlassAction label="Reset search and filters" onPress={reset} />}
              </View>
            </View>
          }
          ListEmptyComponent={result.status === 'error' ? (
            <ScreenState kind="error" title="Couldn’t load contacts" detail="Try reading local storage again."
              action={{ label: 'Try again', onPress: retry }} />
          ) : !contacts ? (
            <ScreenState kind="loading" title="Loading contacts" />
          ) : filtered ? (
            <ScreenState kind="empty" title="No matching contacts" detail="Try another search or relationship tag." />
          ) : (
            <ScreenState kind="empty" title="No saved contacts" detail="Add someone manually or save a contact from a scanned vCard." />
          )}
          renderItem={({ item }) => {
            const name = scanDisplayText(item.full_name) || 'Unnamed contact';
            const context = scanDisplayText(item.subtitle || item.context || '').replace(/\s+/g, ' ').trim();
            return <DirectoryRow title={name} initials={contactInitials(name)}
              detail={item.relationship_tag + (context ? ' · ' + context : '')}
              onPress={() => router.push({ pathname: '/contacts/[id]', params: { id: item.id } })} />;
          }}
        />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  background: { flex: 1, backgroundColor: theme.colors.background },
  fill: { flex: 1 },
  content: { width: '100%', maxWidth: 600, alignSelf: 'center', padding: theme.spacing.md },
  header: { gap: theme.spacing.sm, paddingBottom: theme.spacing.md },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs },
  search: {
    ...theme.typography.body, color: theme.colors.text, backgroundColor: theme.colors.surface,
    borderColor: theme.colors.border, borderWidth: theme.border.width, borderRadius: theme.radius.md,
    minHeight: theme.control.inputHeight, padding: theme.control.inputPadding,
  },
  focused: { borderColor: theme.colors.focus },
});
