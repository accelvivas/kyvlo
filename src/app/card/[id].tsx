import { useSQLiteContext } from 'expo-sqlite';
import { useCallback } from 'react';

import { RecordShell } from '@/components/common/RecordShell';
import { createCardsRepository } from '@/db/cardsRepo';

export default function CardDetailScreen() {
  const db = useSQLiteContext();
  const loadTitle = useCallback(async (id: string) => {
    const item = await createCardsRepository(db).getById(id);
    return item ? item.title || item.fullName || '' : null;
  }, [db]);
  return <RecordShell label="Card" fallback="/" loadTitle={loadTitle}
    detail="Card editing will be available in the next phase." />;
}
