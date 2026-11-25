import { useSQLiteContext } from 'expo-sqlite';
import { useCallback } from 'react';

import { RecordShell } from '@/components/common/RecordShell';
import { createMobileVaultRepository } from '@/db/mobileVault';

export default function VaultItemScreen() {
  const db = useSQLiteContext();
  const loadTitle = useCallback(async (id: string) => {
    const item = await createMobileVaultRepository(db).get(id);
    return item?.title ?? null;
  }, [db]);
  return <RecordShell label="QR" fallback="/vault" loadTitle={loadTitle}
    detail="QR display and protected reveal will be available in a later phase." />;
}
