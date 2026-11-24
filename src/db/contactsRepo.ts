import type { SQLiteBindValue, SQLiteDatabase } from 'expo-sqlite';

import { asRepositoryError, RepositoryError } from '@/db/client';
import { assertId, assertStoredTimestamp, createId, escapeLike, isoTimestamp, nullableText, parseSocials, relationshipTag, serializeSocials, storedRelationshipTag, text } from '@/db/validation';
import type { CreateContactInput, SavedContact, SavedContactRow, UpdateContactInput } from '@/types/models';

function mapContact(row: SavedContactRow): SavedContact {
  const parsed = parseSocials(row.socials_json);
  return {
    id: assertId(row.id), fullName: text(row.full_name, 'fullName'), subtitle: nullableText(row.subtitle, 'subtitle'),
    phone: nullableText(row.phone, 'phone'), email: nullableText(row.email, 'email'), primaryUrl: nullableText(row.primary_url, 'primaryUrl'),
    socials: parsed.socials, rawPayload: nullableText(row.raw_payload, 'rawPayload'), note: nullableText(row.note, 'note'),
    categoryTag: storedRelationshipTag(row.category_tag), createdAt: assertStoredTimestamp(row.created_at, 'created_at'),
    dataWarnings: parsed.warning ? ['socials_json'] : [],
  };
}

export type ContactsRepository = ReturnType<typeof createContactsRepository>;

export function createContactsRepository(db: SQLiteDatabase) {
  async function create(input: CreateContactInput): Promise<SavedContact> {
    const id = input.id === undefined ? createId('contact') : assertId(input.id);
    try {
      await db.runAsync(
        `INSERT INTO saved_contacts
          (id, full_name, subtitle, phone, email, primary_url, socials_json, raw_payload, note, category_tag, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, text(input.fullName, 'fullName'), nullableText(input.subtitle ?? null, 'subtitle'),
          nullableText(input.phone ?? null, 'phone'), nullableText(input.email ?? null, 'email'),
          nullableText(input.primaryUrl ?? null, 'primaryUrl'), input.socials == null ? null : serializeSocials(input.socials),
          nullableText(input.rawPayload ?? null, 'rawPayload'), nullableText(input.note ?? null, 'note'),
          relationshipTag(input.categoryTag ?? 'Personal'), isoTimestamp(input.createdAt)],
      );
      const saved = await get(id);
      if (!saved) throw new RepositoryError('database', 'Contact was not readable after creation.');
      return saved;
    } catch (error) { throw asRepositoryError(error, 'Create contact'); }
  }

  async function list(): Promise<SavedContact[]> {
    try { return (await db.getAllAsync<SavedContactRow>('SELECT * FROM saved_contacts ORDER BY full_name COLLATE NOCASE ASC, created_at DESC, id ASC')).map(mapContact); }
    catch (error) { throw asRepositoryError(error, 'List contacts'); }
  }

  async function get(id: string): Promise<SavedContact | null> {
    try { const row = await db.getFirstAsync<SavedContactRow>('SELECT * FROM saved_contacts WHERE id = ?', [assertId(id)]); return row ? mapContact(row) : null; }
    catch (error) { throw asRepositoryError(error, 'Load contact'); }
  }

  async function update(id: string, input: UpdateContactInput): Promise<SavedContact> {
    const columns: string[] = [];
    const values: SQLiteBindValue[] = [];
    const add = (column: string, value: SQLiteBindValue) => { columns.push(`${column} = ?`); values.push(value); };
    if (input.fullName !== undefined) add('full_name', text(input.fullName, 'fullName'));
    if (input.subtitle !== undefined) add('subtitle', nullableText(input.subtitle, 'subtitle'));
    if (input.phone !== undefined) add('phone', nullableText(input.phone, 'phone'));
    if (input.email !== undefined) add('email', nullableText(input.email, 'email'));
    if (input.primaryUrl !== undefined) add('primary_url', nullableText(input.primaryUrl, 'primaryUrl'));
    if (input.socials !== undefined) add('socials_json', input.socials === null ? null : serializeSocials(input.socials));
    if (input.rawPayload !== undefined) add('raw_payload', nullableText(input.rawPayload, 'rawPayload'));
    if (input.note !== undefined) add('note', nullableText(input.note, 'note'));
    if (input.categoryTag !== undefined) add('category_tag', relationshipTag(input.categoryTag));
    if (columns.length === 0) throw new RepositoryError('invalid_input', 'At least one contact field must be updated.');
    values.push(assertId(id));
    try {
      const result = await db.runAsync(`UPDATE saved_contacts SET ${columns.join(', ')} WHERE id = ?`, values);
      if (result.changes !== 1) throw new RepositoryError('not_found', 'Contact not found.');
      const saved = await get(id);
      if (!saved) throw new RepositoryError('not_found', 'Contact not found after update.');
      return saved;
    } catch (error) { throw asRepositoryError(error, 'Update contact'); }
  }

  async function remove(id: string): Promise<void> {
    try {
      const result = await db.runAsync('DELETE FROM saved_contacts WHERE id = ?', [assertId(id)]);
      if (result.changes !== 1) throw new RepositoryError('not_found', 'Contact not found.');
    } catch (error) { throw asRepositoryError(error, 'Delete contact'); }
  }

  async function search(query: string): Promise<SavedContact[]> {
    const normalized = text(query, 'query', 256).trim().toLocaleLowerCase('en-US');
    if (normalized.length === 0) return list();
    const pattern = `%${escapeLike(normalized)}%`;
    try {
      const rows = await db.getAllAsync<SavedContactRow>(
        `SELECT * FROM saved_contacts
         WHERE LOWER(full_name) LIKE ? ESCAPE '\\'
            OR LOWER(COALESCE(socials_json, '')) LIKE ? ESCAPE '\\'
            OR LOWER(category_tag) LIKE ? ESCAPE '\\'
            OR LOWER(COALESCE(note, '')) LIKE ? ESCAPE '\\'
         ORDER BY full_name COLLATE NOCASE ASC, created_at DESC, id ASC`,
        [pattern, pattern, pattern, pattern],
      );
      return rows.map(mapContact);
    } catch (error) { throw asRepositoryError(error, 'Search contacts'); }
  }

  return Object.freeze({ create, list, get, update, delete: remove, search });
}
