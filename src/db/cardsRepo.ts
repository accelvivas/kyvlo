import type { SQLiteDatabase, SQLiteBindValue } from 'expo-sqlite';

import { asRepositoryError, RepositoryError } from './client';
import { assertId, assertStoredTimestamp, cardMode, nullableText, parseSocials, persona, serializeSocials, socialPlatform, storedCardMode, storedPersona, storedSocialPlatform, text } from './validation';
import type { MyCard, MyCardRow, Persona, UpdateCardInput } from '../types/models';

function mapCard(row: MyCardRow): MyCard {
  const parsed = parseSocials(row.socials_json);
  return {
    id: assertId(row.id), persona: storedPersona(row.persona), title: text(row.title, 'title'), fullName: text(row.full_name, 'fullName'),
    subtitle: nullableText(row.subtitle, 'subtitle'), phone: nullableText(row.phone, 'phone'), email: nullableText(row.email, 'email'),
    websiteUrl: nullableText(row.website_url, 'websiteUrl'), socials: parsed.socials ?? [], defaultMode: storedCardMode(row.default_mode),
    primaryLinkPlatform: row.primary_link_key === null || row.primary_link_key === 'portfolio'
      ? row.primary_link_key : storedSocialPlatform(row.primary_link_key),
    accentColor: text(row.accent_color, 'accentColor', 64), sortOrder: row.sort_order,
    updatedAt: assertStoredTimestamp(row.updated_at, 'updated_at'), dataWarnings: parsed.warning ? ['socials_json'] : [],
  };
}

export type CardsRepository = ReturnType<typeof createCardsRepository>;

export function createCardsRepository(db: SQLiteDatabase) {
  async function getAll(): Promise<MyCard[]> {
    try { return (await db.getAllAsync<MyCardRow>('SELECT * FROM my_cards ORDER BY sort_order ASC, persona ASC')).map(mapCard); }
    catch (error) { throw asRepositoryError(error, 'Load cards'); }
  }

  async function getById(id: string): Promise<MyCard | null> {
    try { const row = await db.getFirstAsync<MyCardRow>('SELECT * FROM my_cards WHERE id = ?', [assertId(id)]); return row ? mapCard(row) : null; }
    catch (error) { throw asRepositoryError(error, 'Load card'); }
  }

  async function getByPersona(value: Persona): Promise<MyCard | null> {
    try { const row = await db.getFirstAsync<MyCardRow>('SELECT * FROM my_cards WHERE persona = ?', [persona(value)]); return row ? mapCard(row) : null; }
    catch (error) { throw asRepositoryError(error, 'Load card'); }
  }

  async function update(id: string, input: UpdateCardInput): Promise<MyCard> {
    const columns: string[] = [];
    const values: SQLiteBindValue[] = [];
    const add = (column: string, value: SQLiteBindValue) => { columns.push(`${column} = ?`); values.push(value); };
    if (input.title !== undefined) add('title', text(input.title, 'title'));
    if (input.fullName !== undefined) add('full_name', text(input.fullName, 'fullName'));
    if (input.subtitle !== undefined) add('subtitle', nullableText(input.subtitle, 'subtitle'));
    if (input.phone !== undefined) add('phone', nullableText(input.phone, 'phone'));
    if (input.email !== undefined) add('email', nullableText(input.email, 'email'));
    if (input.websiteUrl !== undefined) add('website_url', nullableText(input.websiteUrl, 'websiteUrl'));
    if (input.socials !== undefined) add('socials_json', serializeSocials(input.socials));
    if (input.defaultMode !== undefined) add('default_mode', cardMode(input.defaultMode));
    if (input.primaryLinkPlatform !== undefined) {
      const key = input.primaryLinkPlatform;
      add('primary_link_key', key === null || key === 'portfolio' ? key : socialPlatform(key));
    }
    if (input.accentColor !== undefined) add('accent_color', text(input.accentColor, 'accentColor', 64));
    if (columns.length === 0) throw new RepositoryError('invalid_input', 'At least one card field must be updated.');
    add('updated_at', new Date().toISOString());
    values.push(assertId(id));
    try {
      const result = await db.runAsync(`UPDATE my_cards SET ${columns.join(', ')} WHERE id = ?`, values);
      if (result.changes !== 1) throw new RepositoryError('not_found', 'Card not found.');
      const updated = await getById(id);
      if (!updated) throw new RepositoryError('not_found', 'Card not found after update.');
      return updated;
    } catch (error) { throw asRepositoryError(error, 'Update card'); }
  }

  return Object.freeze({ getAll, getById, getByPersona, update });
}
