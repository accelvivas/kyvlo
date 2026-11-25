import { useSQLiteContext } from 'expo-sqlite';
import { useCallback } from 'react';

import { RecordShell } from '@/components/common/RecordShell';
import { createContactsRepository } from '@/db/contactsRepo';

export default function ContactDetailScreen() {
  const db = useSQLiteContext();
  const loadTitle = useCallback(async (id: string) => {
    const contact = await createContactsRepository(db).get(id);
    return contact?.fullName ?? null;
  }, [db]);
  return <RecordShell label="Contact" fallback="/contacts" loadTitle={loadTitle}
    detail="Contact details and actions will be available in a later phase." />;
}
