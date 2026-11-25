import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useContext, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DirectoryRow } from '@/components/common/DirectoryRow';
import { GlassAction } from '@/components/common/GlassAction';
import { GlassSurface } from '@/components/common/GlassSurface';
import { GlassTabContext, GlassTabScene } from '@/components/common/GlassTabScene';
import { ScreenState } from '@/components/common/ScreenState';
import { theme } from '@/constants/theme';
import { createMobileVaultRepository } from '@/db/mobileVault';
import { useRouteData } from '@/hooks/useRouteData';
import { QR_CATEGORIES, type QrCategory, type VaultQr } from '@/types/models';
import { partitionVaultRows, VAULT_CATEGORIES } from '@/utils/vaultPolicy';

function open(id: string) {
  router.push({ pathname: '/vault/view/[id]', params: { id } });
}

type Summary = Pick<VaultQr, 'id' | 'title' | 'category' | 'isPinned' | 'isSensitive' | 'renderType'>;
const categories = ['all', ...QR_CATEGORIES] as const;

export default function VaultScreen() {
  const db = useSQLiteContext();
  const tab = useContext(GlassTabContext);
  const [category, setCategory] = useState<QrCategory | 'all'>('all');
  const load = useCallback(async () => {
    const repo = createMobileVaultRepository(db);
    const rows = (await repo.list()).map(({ id, title, category, isPinned, isSensitive, renderType }): Summary =>
      ({ id, title, category, isPinned, isSensitive, renderType }));
    const pending = await repo.cleanupOrphans().catch(() => 1);
    return { rows, pending };
  }, [db]);
  const { result, retry } = useRouteData(load);
  const rows = result.status === 'ready' ? result.value.rows : [];
  const { pinned, items } = partitionVaultRows(rows, category);

  const list = (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[styles.content, { paddingBottom: (tab?.bottomInset ?? 0) + theme.spacing.lg }]}
        scrollIndicatorInsets={{ bottom: tab?.bottomInset ?? 0 }}
        ListHeaderComponent={(
          <View style={styles.header}>
            <View style={styles.headline}>
              <Text accessibilityRole="header" style={styles.title}>QR Vault</Text>
              <GlassAction label="Add QR" primary onPress={() => router.push('/vault/add')} />
            </View>
            {pinned.length > 0 && (
              <View style={styles.section}>
                <Text accessibilityRole="header" style={styles.heading}>Pinned</Text>
                <GlassSurface variant="quiet" style={styles.pinned}>
                  {pinned.map((item) => (
                    <GlassAction key={item.id} label={item.title} onPress={() => open(item.id)} />
                  ))}
                </GlassSurface>
              </View>
            )}
            <View style={styles.filters}>
              {categories.map((item) => (
                <GlassAction key={item} label={item === 'all' ? 'All' : VAULT_CATEGORIES[item]}
                  selected={category === item} primary={category === item} onPress={() => setCategory(item)} />
              ))}
            </View>
            {result.status === 'ready' && result.value.pending > 0 && (
              <ScreenState kind="error" title="Cleanup pending" detail="A removed item has local storage that still needs cleanup."
                action={{ label: 'Retry cleanup', onPress: retry }} />
            )}
          </View>
        )}
        renderItem={({ item }) => (
          <View style={styles.row}>
            <DirectoryRow title={item.title} detail={[VAULT_CATEGORIES[item.category],
              item.isSensitive ? 'Protected' : item.renderType === 'image' ? 'Original image' : 'Vector QR'].join(' · ')}
              onPress={() => open(item.id)} />
          </View>
        )}
        ListEmptyComponent={(
          <View style={styles.row}>
            {result.status === 'loading' && <ScreenState kind="loading" title="Loading vault" />}
            {result.status === 'error' && <ScreenState kind="error" title="Couldn’t load the vault" detail="Try reading local storage again."
              action={{ label: 'Try again', onPress: retry }} />}
            {result.status === 'ready' && (rows.length === 0 ? (
              <ScreenState kind="empty" title="Your vault is empty" detail="Saved QR codes will be available here offline." />
            ) : <ScreenState kind="empty" title="No more codes in this view" detail="Pinned shortcuts stay available above the filters." />)}
          </View>
        )}
      />
    </SafeAreaView>
  );
  return tab ? <GlassTabScene registerTarget={tab.registerTarget}>{list}</GlassTabScene> : list;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.colors.background },
  content: { paddingHorizontal: theme.spacing.lg, paddingTop: theme.spacing.lg },
  header: { width: '100%', maxWidth: 560, alignSelf: 'center', gap: theme.spacing.md, paddingBottom: theme.spacing.sm },
  headline: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: theme.spacing.sm },
  title: { ...theme.typography.largeTitle, color: theme.colors.text },
  section: { gap: theme.spacing.sm },
  heading: { ...theme.typography.heading, color: theme.colors.text },
  pinned: { padding: theme.spacing.xs, flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs },
  row: { width: '100%', maxWidth: 560, alignSelf: 'center' },
});
