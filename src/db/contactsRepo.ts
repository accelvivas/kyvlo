import type { SQLiteBindValue, SQLiteDatabase } from 'expo-sqlite';

import type { ContactVCardDetails, CreateContactInput, RelationshipTag, SavedContact, SavedContactRow, UpdateContactInput } from '../types/models';
import { contactSearchKey, contactSearchText, containsWifiSecret } from '../utils/contactSearch';
import { asRepositoryError, RepositoryError } from './client';
import { assertId, assertStoredTimestamp, createId, escapeLike, isoTimestamp, nullableText, parseSocials, relationshipTag, serializeSocials, storedRelationshipTag, text } from './validation';

type DirectoryRow = Pick<SavedContactRow, 'id' | 'full_name' | 'subtitle' | 'relationship_tag'> & { context: string | null };
const directoryOrder = 'ORDER BY full_name COLLATE NOCASE ASC, created_at DESC, id ASC';
const writeQueues = new WeakMap<SQLiteDatabase, Promise<unknown>>();

export class ContactDuplicateError extends RepositoryError {
  constructor(public readonly existingId: string) {
    super('conflict', 'A similar contact is already saved.');
  }
}

function detailsFromJson(json: string | null): ContactVCardDetails | null {
  if (!json) return null;
  try {
    const value = JSON.parse(json) as ContactVCardDetails | null;
    if (!value || Array.isArray(value) || typeof value !== 'object') return null;
    const name = value.name;
    return {
      name: name && typeof name === 'object' ? {
        given: typeof name.given === 'string' ? name.given : undefined,
        family: typeof name.family === 'string' ? name.family : undefined,
        additional: typeof name.additional === 'string' ? name.additional : undefined,
        prefix: typeof name.prefix === 'string' ? name.prefix : undefined,
        suffix: typeof name.suffix === 'string' ? name.suffix : undefined,
      } : undefined,
      phones: stringList(value.phones),
      emails: stringList(value.emails),
      urls: stringList(value.urls),
    };
  } catch {
    return null;
  }
}

function stringList(values: unknown): string[] | undefined {
  return Array.isArray(values) ? values.filter((value): value is string => typeof value === 'string') : undefined;
}

function mapContact(row: SavedContactRow): SavedContact {
  const parsed = parseSocials(row.socials_json);
  const vcardDetails = detailsFromJson(row.vcard_details_json);
  return {
    id: assertId(row.id), fullName: text(row.full_name, 'fullName'), subtitle: row.subtitle,
    phone: row.phone, email: row.email, primaryUrl: row.primary_url, socials: parsed.socials,
    rawPayload: row.raw_payload, note: row.note, categoryTag: storedRelationshipTag(row.relationship_tag),
    createdAt: assertStoredTimestamp(row.created_at, 'created_at'), vcardDetails,
    dataWarnings: [
      ...(parsed.warning ? ['socials_json'] : []),
      ...(row.vcard_details_json && !vcardDetails ? ['vcard_details_json'] : []),
    ],
  };
}

function contactValues(contact: CreateContactInput) {
  const name = text(contact.fullName, 'fullName').trim();
  if (!name) throw new RepositoryError('invalid_input', 'Enter a contact name.');
  const tag = relationshipTag(contact.categoryTag ?? 'Personal');
  const note = nullableText(contact.note ?? null, 'note');
  const socials = contact.socials == null ? null : serializeSocials(contact.socials);
  const details = contact.vcardDetails;
  if ([
    name, note, contact.subtitle, contact.phone, contact.email, contact.primaryUrl,
    ...Object.values(details?.name ?? {}), ...details?.phones ?? [], ...details?.emails ?? [], ...details?.urls ?? [],
    ...(contact.socials ?? []).map(({ value }) => value),
  ].some((value) => typeof value === 'string' && containsWifiSecret(value))) {
    throw new RepositoryError('invalid_input', 'Wi-Fi QR payloads belong in the protected vault.');
  }
  const values: SQLiteBindValue[] = [
    name, nullableText(contact.subtitle ?? null, 'subtitle'), nullableText(contact.phone ?? null, 'phone'),
    nullableText(contact.email ?? null, 'email'), nullableText(contact.primaryUrl ?? null, 'primaryUrl'),
    socials, note, tag, contact.vcardDetails ? JSON.stringify(contact.vcardDetails) : null,
    contactSearchKey(name, tag, note, socials),
  ];
  return values;
}

const normalizePhone = (value: string) => value.replace(/\D/g, '');
function identityKeys(contact: Pick<CreateContactInput, 'phone' | 'email' | 'socials' | 'vcardDetails'>) {
  const phones = [contact.phone, ...contact.vcardDetails?.phones ?? []].flatMap((phone) => phone ? [normalizePhone(phone)] : []);
  const emails = [contact.email, ...contact.vcardDetails?.emails ?? []].flatMap((email) => email ? [contactSearchText(email.trim())] : []);
  return {
    direct: [...phones.filter((value) => value.length >= 7).map((value) => 'tel:' + value), ...emails.map((value) => 'email:' + value)],
    social: (contact.socials ?? []).map(({ platform, value }) => platform + ':' + contactSearchText(value.trim().replace(/^@/, ''))),
  };
}

export type ContactsRepository = ReturnType<typeof createContactsRepository>;

export function createContactsRepository(db: SQLiteDatabase) {
  function write<T>(operation: () => Promise<T>) {
    const pending = (writeQueues.get(db) ?? Promise.resolve()).then(operation);
    writeQueues.set(db, pending.catch(() => undefined));
    return pending;
  }

  async function get(id: string): Promise<SavedContact | null> {
    try {
      const row = await db.getFirstAsync<SavedContactRow>('SELECT * FROM saved_contacts WHERE id = ?', [assertId(id)]);
      return row ? mapContact(row) : null;
    } catch (error) { throw asRepositoryError(error, 'Load contact'); }
  }

  async function requireContact(id: string) {
    const contact = await get(id);
    if (!contact) throw new RepositoryError('not_found', 'Contact not found.');
    return contact;
  }

  async function findDuplicate(input: CreateContactInput) {
    const incoming = identityKeys(input);
    const name = contactSearchText(input.fullName.trim());
    const rows = await db.getAllAsync<Pick<SavedContactRow, 'id' | 'full_name' | 'phone' | 'email' | 'socials_json' | 'vcard_details_json'>>(
      'SELECT id, full_name, phone, email, socials_json, vcard_details_json FROM saved_contacts ' + directoryOrder,
    );
    return rows.find((row) => {
      const stored = identityKeys({ phone: row.phone, email: row.email, socials: parseSocials(row.socials_json).socials,
        vcardDetails: detailsFromJson(row.vcard_details_json) });
      if (incoming.direct.some((key) => stored.direct.includes(key))) return true;
      if (name !== contactSearchText(row.full_name.trim())) return false;
      return incoming.social.some((key) => stored.social.includes(key)) ||
        (incoming.direct.length + incoming.social.length + stored.direct.length + stored.social.length === 0);
    });
  }

  function create(input: CreateContactInput, allowDuplicate = false): Promise<SavedContact> {
    return write(async () => {
      try {
        const id = input.id === undefined ? createId('contact') : assertId(input.id);
        const values = contactValues(input);
        if (input.rawPayload != null) throw new RepositoryError('invalid_input', 'Save reviewed contact fields only.');
        const match = allowDuplicate ? undefined : await findDuplicate(input);
        if (match) throw new ContactDuplicateError(match.id);
        await db.runAsync(
          'INSERT INTO saved_contacts (full_name, subtitle, phone, email, primary_url, socials_json, note, relationship_tag, vcard_details_json, search_key, id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [...values, id, isoTimestamp(input.createdAt)],
        );
        return await requireContact(id);
      } catch (error) { throw asRepositoryError(error, 'Create contact'); }
    });
  }

  function update(id: string, input: UpdateContactInput): Promise<SavedContact> {
    return write(async () => {
      try {
        const current = await requireContact(id);
        if (input.rawPayload != null) throw new RepositoryError('invalid_input', 'Save reviewed contact fields only.');
        const patch = Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined));
        if (!Object.keys(patch).length) throw new RepositoryError('invalid_input', 'At least one contact field must be updated.');
        await db.runAsync(
          'UPDATE saved_contacts SET full_name = ?, subtitle = ?, phone = ?, email = ?, primary_url = ?, socials_json = ?, note = ?, relationship_tag = ?, vcard_details_json = ?, search_key = ? WHERE id = ?',
          [...contactValues({ ...current, ...patch }), id],
        );
        return await requireContact(id);
      } catch (error) { throw asRepositoryError(error, 'Update contact'); }
    });
  }

  function remove(id: string): Promise<void> {
    return write(async () => {
      try {
        const result = await db.runAsync('DELETE FROM saved_contacts WHERE id = ?', [assertId(id)]);
        if (result.changes !== 1) throw new RepositoryError('not_found', 'Contact not found.');
      } catch (error) { throw asRepositoryError(error, 'Delete contact'); }
    });
  }

  async function directory(query = '', tag?: RelationshipTag) {
    const normalized = contactSearchText(text(query, 'query', 256).trim());
    const filter = tag === undefined ? null : relationshipTag(tag);
    const pattern = '%' + escapeLike(normalized) + '%';
    try {
      return await db.getAllAsync<DirectoryRow>(
        "SELECT id, full_name, subtitle, relationship_tag, SUBSTR(note, 1, 160) AS context FROM saved_contacts " +
        "WHERE (? IS NULL OR relationship_tag = ?) AND (? = '' OR search_key LIKE ? ESCAPE '\\')" +
        ' ' + directoryOrder, [filter, filter, normalized, pattern],
      );
    } catch (error) { throw asRepositoryError(error, 'Search contacts'); }
  }

  return Object.freeze({ create, get, update, delete: remove, directory });
}
