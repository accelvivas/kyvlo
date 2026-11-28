import { selectionAsync } from 'expo-haptics';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useContext, useMemo, useRef, useState } from 'react';
import { FlatList, Modal, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CardAction, CardIcon, DeckAtmosphere } from '@/components/cards/CardVisuals';
import { GlassSurface } from '@/components/common/GlassSurface';
import { GlassTabContext, GlassTabScene } from '@/components/common/GlassTabScene';
import { ScreenState } from '@/components/common/ScreenState';
import { VaultQRCard, vaultCategoryIcons } from '@/components/vault/VaultQRCard';
import { theme } from '@/constants/theme';
import { createMobileVaultRepository } from '@/db/mobileVault';
import { VaultError } from '@/db/vaultSecrets';
import { useRouteData } from '@/hooks/useRouteData';
import { QR_CATEGORIES, type QrCategory } from '@/types/models';
import { confirmCardSave } from '@/utils/cardHaptics';
import { selectVaultCollection, vaultSummary, type VaultSummary } from '@/utils/vaultCollection';
import { VAULT_CATEGORIES } from '@/utils/vaultPolicy';

const categories = ['all', ...QR_CATEGORIES] as const;
type Category = (typeof categories)[number];
const noRows: VaultSummary[] = [];
const labels: Record<QrCategory, string> = {
  payment: 'No payment QR codes', wifi: 'No Wi-Fi QR codes', loyalty: 'No loyalty or ID QR codes', other: 'No other QR codes',
};

function open(id: string) {
  router.push({ pathname: '/vault/view/[id]', params: { id } });
}

function add() {
  if (Platform.OS !== 'web') void selectionAsync().catch(() => {});
  router.push('/vault/add');
}

export default function VaultScreen() {
  const db = useSQLiteContext();
  const tab = useContext(GlassTabContext);
  const repo = useMemo(() => createMobileVaultRepository(db), [db]);
  const [category, setCategory] = useState<Category>('all');
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [selected, setSelected] = useState<VaultSummary>();
  const [working, setWorking] = useState(false);
  const [notice, setNotice] = useState<string>();
  const pinBusy = useRef(false);
  const list = useRef<FlatList<VaultSummary>>(null);

  const load = useCallback(async () => {
    const rows = (await repo.list()).map(vaultSummary);
    const pending = await repo.cleanupOrphans().catch(() => 1);
    return { rows, pending };
  }, [repo]);
  const { result, retry, updateReady } = useRouteData(load);
  const rows = result.status === 'ready' ? result.value.rows : noRows;
  const { pinned, items } = useMemo(() => selectVaultCollection(rows, category, query), [rows, category, query]);

  useFocusEffect(useCallback(() => () => setSelected(undefined), []));

  const manage = useCallback((entry: VaultSummary) => {
    setNotice(undefined);
    setSelected(entry);
  }, []);
  const renderItem = useCallback(({ item }: { item: VaultSummary }) =>
    <View style={styles.row}><VaultQRCard item={item} onOpen={open} onManage={manage} /></View>, [manage]);

  function chooseFilter(next: Category) {
    if (next === category) return;
    list.current?.scrollToOffset({ offset: 0, animated: false });
    setCategory(next);
  }

  async function togglePin(item: VaultSummary) {
    if (pinBusy.current) return;
    pinBusy.current = true;
    setWorking(true);
    setNotice(undefined);
    try {
      const updated = vaultSummary(await repo.updatePin(item.id, !item.isPinned));
      updateReady((current) => ({ ...current, rows: current.rows.map((row) => row.id === updated.id ? updated : row) }));
      setSelected(undefined);
      confirmCardSave();
    } catch (error) {
      setNotice(error instanceof VaultError ? error.message : 'Couldn’t update the pin. Try again from QR details.');
    } finally {
      pinBusy.current = false;
      setWorking(false);
    }
  }

  const empty = result.status === 'ready' && pinned.length === 0 && items.length === 0;

  const scene = (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <DeckAtmosphere />
      <FlatList ref={list} data={items} keyExtractor={(item) => item.id} keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag" style={styles.list}
        contentContainerStyle={[styles.content, { paddingBottom: (tab?.bottomInset ?? 0) + theme.spacing.lg }]}
        scrollIndicatorInsets={{ bottom: tab?.bottomInset ?? 0 }}
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.headline}>
              <Text accessibilityRole="header" style={styles.title}>QR Vault</Text>
              <CardAction label="Add QR" icon="plus" appearance="primary" onPress={add} style={styles.add} />
            </View>
            <View style={styles.accent} />
            <Text style={styles.description}>Your saved QR codes, organized and secure.</Text>
            <View style={styles.filters}>
              {categories.map((item) => (
                <CardAction key={item} label={item === 'all' ? 'All' : VAULT_CATEGORIES[item]}
                  icon={vaultCategoryIcons[item]} selected={category === item} onPress={() => chooseFilter(item)} style={styles.chip} />
              ))}
              {rows.length > 0 && <CardAction label={searching ? 'Close search' : 'Search saved titles'} icon="search" compact
                selected={searching} style={styles.searchToggle} onPress={() => {
                  setSearching(!searching);
                  if (searching) setQuery('');
                }} />}
            </View>
            {searching && <View style={styles.searchBar}>
              <TextInput autoFocus accessibilityLabel="Search saved QR titles" placeholder="Search saved titles"
                maxLength={256} value={query} onChangeText={setQuery} autoCorrect={false} returnKeyType="search"
                onFocus={() => setSearchFocused(true)} onBlur={() => setSearchFocused(false)}
                placeholderTextColor={theme.colors.textMuted} selectionColor={theme.colors.accent}
                keyboardAppearance="dark" style={[styles.search, searchFocused && styles.focused]} />
              {query.length > 0 && <CardAction label="Clear search" onPress={() => setQuery('')} />}
            </View>}
            {result.status === 'ready' && result.value.pending > 0 && (
              <ScreenState kind="error" title="Cleanup pending" detail="A removed item has local storage that still needs cleanup."
                action={{ label: 'Retry cleanup', onPress: retry }} />
            )}
            {pinned.length > 0 && (
              <View style={styles.pinned}>
                <View style={styles.sectionTitle}>
                  <CardIcon name="pin" size={17} color={theme.colors.focus} />
                  <Text accessibilityRole="header" style={styles.heading}>Pinned</Text>
                </View>
                {pinned.map((item) => <VaultQRCard key={item.id} item={item} onOpen={open} onManage={manage} />)}
              </View>
            )}
            {pinned.length > 0 && items.length > 0 && <Text accessibilityRole="header" style={styles.heading}>Saved codes</Text>}
          </View>
        }
        renderItem={renderItem}
        ListEmptyComponent={
          <View style={styles.row}>
            {result.status === 'loading' && <View style={styles.pinned} accessibilityLabel="Loading QR Vault">
              {[0, 1, 2].map((index) => <View key={index} style={styles.skeleton} importantForAccessibility="no-hide-descendants">
                <View style={styles.skeletonTile} /><View style={styles.skeletonLines}>
                  <View style={styles.skeletonTitle} /><View style={styles.skeletonMeta} />
                </View>
              </View>)}
            </View>}
            {result.status === 'error' && <ScreenState kind="error" title="Couldn’t load the vault" detail="Try reading local storage again."
              action={{ label: 'Try again', onPress: retry }} />}
            {empty && <GlassSurface variant="quiet" radius={22} style={styles.empty}>
              <View style={styles.emptyIcon}><CardIcon name={rows.length && !query.trim() ? vaultCategoryIcons[category] : 'qr'} /></View>
              {rows.length === 0 ? (
                <ScreenState kind="empty" title="Your QR Vault is empty" detail="Save your payment, Wi-Fi, and loyalty QR codes for quick access."
                  action={{ label: 'Add your first QR', onPress: add }} />
              ) : query.trim() ? (
                <ScreenState kind="empty" title="No matching titles" detail="Try a different search or clear it to see this category."
                  action={{ label: 'Clear search', onPress: () => setQuery('') }} />
              ) : category !== 'all' ? (
                <ScreenState kind="empty" title={labels[category]} detail="Saved codes in this category will appear here."
                  action={{ label: 'Show all codes', onPress: () => chooseFilter('all') }} />
              ) : null}
            </GlassSurface>}
          </View>
        }
      />
      {selected && <Modal visible transparent animationType="none" onRequestClose={() => { if (!working) setSelected(undefined); }}>
        <SafeAreaView style={styles.scrim} accessibilityViewIsModal>
          <GlassSurface variant="modal" radius={22} style={styles.menu}>
            <Text accessibilityRole="header" style={styles.heading} numberOfLines={2}>{selected.title}</Text>
            {notice && <Text accessibilityLiveRegion="polite" style={styles.error}>{notice}</Text>}
            <CardAction label={selected.isPinned ? 'Unpin QR' : 'Pin QR'} icon="pin" disabled={working}
              onPress={() => { void togglePin(selected); }} />
            <CardAction label="Open QR details" icon="right" disabled={working}
              onPress={() => { setSelected(undefined); open(selected.id); }} />
            <CardAction label="Cancel" disabled={working} onPress={() => setSelected(undefined)} />
          </GlassSurface>
        </SafeAreaView>
      </Modal>}
    </SafeAreaView>
  );

  return tab ? <GlassTabScene registerTarget={tab.registerTarget}>{scene}</GlassTabScene> : scene;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.background },
  list: { flex: 1 },
  content: { paddingHorizontal: theme.spacing.comfortable, paddingTop: theme.spacing.lg },
  header: { width: '100%', maxWidth: 560, alignSelf: 'center', gap: theme.spacing.compact, paddingBottom: theme.spacing.md },
  headline: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: theme.spacing.sm },
  title: { ...theme.typography.largeTitle, fontSize: 32, color: theme.colors.text, flexShrink: 1 },
  accent: { height: 3, width: 28, borderRadius: 2, backgroundColor: theme.colors.accent },
  description: { ...theme.typography.body, color: theme.colors.textMuted },
  add: { minHeight: theme.control.minTouchTarget, borderRadius: 22, paddingHorizontal: theme.spacing.compact },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs, marginTop: theme.spacing.sm },
  chip: { borderRadius: 24, paddingHorizontal: 9 },
  searchToggle: { borderRadius: 24 },
  searchBar: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs },
  search: { ...theme.typography.body, color: theme.colors.text, minHeight: 48, flex: 1, minWidth: 140,
    backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.glass.border, borderRadius: 15, paddingHorizontal: 12 },
  focused: { borderColor: theme.colors.focus },
  pinned: { gap: theme.spacing.compact },
  sectionTitle: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs },
  heading: { ...theme.typography.heading, color: theme.colors.text },
  row: { width: '100%', maxWidth: 560, alignSelf: 'center', marginBottom: theme.spacing.compact },
  skeleton: { flexDirection: 'row', alignItems: 'center', gap: 13, padding: 14, minHeight: 92, borderRadius: 22,
    borderColor: theme.glass.border, borderWidth: 1, backgroundColor: theme.vault.cardTint },
  skeletonTile: { width: 50, height: 50, borderRadius: 14, backgroundColor: theme.cardDeck.control },
  skeletonLines: { flex: 1, gap: 9 },
  skeletonTitle: { width: '62%', height: 14, borderRadius: 4, backgroundColor: theme.cardDeck.control },
  skeletonMeta: { width: '38%', height: 10, borderRadius: 4, backgroundColor: theme.cardDeck.control },
  empty: { paddingTop: theme.spacing.lg },
  emptyIcon: { alignSelf: 'center', padding: 13, borderRadius: 14, borderColor: theme.glass.activeBorder,
    borderWidth: 1, backgroundColor: theme.cardDeck.control },
  scrim: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(6,9,16,0.83)', padding: theme.spacing.md },
  menu: { width: '100%', maxWidth: 520, alignSelf: 'center', padding: theme.spacing.lg, gap: theme.spacing.sm },
  error: { ...theme.typography.secondary, color: theme.colors.error },
});
