import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { DirectoryRow } from '@/components/common/DirectoryRow';
import { GlassAction } from '@/components/common/GlassAction';
import { GlassSurface } from '@/components/common/GlassSurface';
import { Screen } from '@/components/common/Screen';
import { ScreenState } from '@/components/common/ScreenState';
import { theme } from '@/constants/theme';
import { createMobileVaultRepository } from '@/db/mobileVault';
import { useRouteData } from '@/hooks/useRouteData';
import type { VaultQr } from '@/types/models';

function open(item: Pick<VaultQr, 'id'>) {
  router.push({ pathname: '/vault/view/[id]', params: { id: item.id } });
}

export default function VaultScreen() {
  const db = useSQLiteContext();
  const load = useCallback(async () => (await createMobileVaultRepository(db).list())
    .map(({ id, title, isPinned, isSensitive }) => ({ id, title, isPinned, isSensitive })), [db]);
  const { result, retry } = useRouteData(load);
  const pinned = result.status === 'ready' ? result.value.filter((item) => item.isPinned) : [];

  return (
    <Screen variant="tab" title="QR Vault">
      <View style={styles.section}>
        <GlassAction label="Add QR" primary onPress={() => router.push('/vault/add')} />
      </View>
      {result.status === 'loading' && <ScreenState kind="loading" title="Loading vault" />}
      {result.status === 'error' && <ScreenState kind="error" title="Couldn’t load the vault" detail="Try reading local storage again."
        action={{ label: 'Try again', onPress: retry }} />}
      {result.status === 'ready' && (result.value.length === 0 ? (
        <ScreenState kind="empty" title="Your vault is empty" detail="Saved QR codes will be available here offline." />
      ) : (
        <>
          {pinned.length > 0 && (
            <View style={styles.section}>
              <Text accessibilityRole="header" style={styles.heading}>Pinned</Text>
              <GlassSurface variant="quiet" style={styles.pinned}>
                {pinned.map((item) => <GlassAction key={item.id} label={item.title || 'Saved QR'} onPress={() => open(item)} />)}
              </GlassSurface>
            </View>
          )}
          <View style={styles.section}>
            <Text accessibilityRole="header" style={styles.heading}>Saved QR codes</Text>
            {result.value.map((item) => (
              <DirectoryRow key={item.id} title={item.title || 'Saved QR'} detail={item.isSensitive ? 'Protected' : undefined}
                onPress={() => open(item)} />
            ))}
          </View>
        </>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: theme.spacing.lg, gap: theme.spacing.sm },
  heading: { ...theme.typography.heading, color: theme.colors.text },
  pinned: { padding: theme.spacing.sm, flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs },
});
