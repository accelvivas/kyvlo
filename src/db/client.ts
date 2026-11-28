import type { SQLiteDatabase } from 'expo-sqlite';

import type { Persona } from '../types/models';
import { contactSearchKey } from '../utils/contactSearch';

export const DATABASE_NAME = 'kyvlo.db';
export const DATABASE_VERSION = 7;

export type RepositoryErrorCode = 'invalid_input' | 'not_found' | 'conflict' | 'data_corruption' | 'database';

export class RepositoryError extends Error {
  constructor(public readonly code: RepositoryErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'RepositoryError';
  }
}

const personaSeeds: readonly { id: string; persona: Persona; sortOrder: number; accent: string }[] = [
  { id: 'card-professional', persona: 'professional', sortOrder: 0, accent: '#418BFF' },
  { id: 'card-social', persona: 'social', sortOrder: 1, accent: '#C65D9E' },
  { id: 'card-gaming', persona: 'gaming', sortOrder: 2, accent: '#9675DF' },
];

const schemaV1 = `
  CREATE TABLE IF NOT EXISTS my_cards (
    id TEXT PRIMARY KEY NOT NULL,
    persona TEXT NOT NULL CHECK (persona IN ('professional', 'social', 'gaming')),
    title TEXT NOT NULL,
    full_name TEXT NOT NULL,
    subtitle TEXT DEFAULT NULL,
    phone TEXT DEFAULT NULL,
    email TEXT DEFAULT NULL,
    website_url TEXT DEFAULT NULL,
    socials_json TEXT NOT NULL,
    default_mode TEXT NOT NULL DEFAULT 'vcard' CHECK (default_mode IN ('vcard', 'primary_link')),
    primary_link_platform TEXT DEFAULT NULL CHECK (primary_link_platform IS NULL OR primary_link_platform IN ('linkedin', 'instagram', 'facebook', 'x', 'tiktok', 'youtube', 'github', 'discord', 'twitch', 'other')),
    accent_color TEXT NOT NULL,
    sort_order INTEGER NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE (persona)
  );

  CREATE TABLE IF NOT EXISTS vault_qrs (
    id TEXT PRIMARY KEY NOT NULL,
    title TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('payment', 'wifi', 'loyalty', 'other')),
    render_type TEXT NOT NULL CHECK (render_type IN ('vector', 'image')),
    payload_ref TEXT NOT NULL,
    image_uri TEXT DEFAULT NULL,
    is_sensitive INTEGER NOT NULL DEFAULT 0 CHECK (is_sensitive IN (0, 1)),
    is_pinned INTEGER NOT NULL DEFAULT 0 CHECK (is_pinned IN (0, 1)),
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS saved_contacts (
    id TEXT PRIMARY KEY NOT NULL,
    full_name TEXT NOT NULL,
    subtitle TEXT DEFAULT NULL,
    phone TEXT DEFAULT NULL,
    email TEXT DEFAULT NULL,
    primary_url TEXT DEFAULT NULL,
    socials_json TEXT DEFAULT NULL,
    raw_payload TEXT DEFAULT NULL,
    note TEXT DEFAULT NULL,
    category_tag TEXT NOT NULL DEFAULT 'Personal' CHECK (category_tag IN ('Personal', 'Professional', 'Client', 'Lead', 'Other')),
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_my_cards_sort_order ON my_cards (sort_order, persona);
  CREATE INDEX IF NOT EXISTS idx_vault_qrs_pinned_created ON vault_qrs (is_pinned DESC, created_at DESC, id);
  CREATE INDEX IF NOT EXISTS idx_vault_qrs_category ON vault_qrs (category);
  CREATE INDEX IF NOT EXISTS idx_saved_contacts_name ON saved_contacts (full_name COLLATE NOCASE, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_saved_contacts_tag ON saved_contacts (category_tag COLLATE NOCASE);
`;

export async function migrateDatabase(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  const versionRow = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const currentVersion = versionRow?.user_version ?? 0;

  if (currentVersion > DATABASE_VERSION) {
    throw new RepositoryError('database', `Database version ${currentVersion} is newer than supported version ${DATABASE_VERSION}.`);
  }
  if (currentVersion === DATABASE_VERSION) {
    const seeded = await db.getFirstAsync<{ total: number }>('SELECT count(*) AS total FROM my_cards');
    if (seeded?.total === personaSeeds.length) return;
  }
  await db.withTransactionAsync(async () => {
    if (currentVersion < 1) {
      await db.execAsync(schemaV1);
    }

    const now = new Date().toISOString();
    for (const seed of personaSeeds) {
      await db.runAsync(
        `INSERT INTO my_cards
          (id, persona, title, full_name, socials_json, default_mode, accent_color, sort_order, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(persona) DO NOTHING`,
        [seed.id, seed.persona, '', '', '[]', 'vcard', seed.accent, seed.sortOrder, now],
      );
    }

    if (currentVersion < 2) {
      await db.execAsync(`
        CREATE TABLE IF NOT EXISTS vault_secret_keys (key TEXT PRIMARY KEY NOT NULL);
        PRAGMA user_version = 2;
      `);
    }
    if (currentVersion < 3) {
      await db.execAsync(`
        ALTER TABLE my_cards ADD COLUMN primary_link_key TEXT DEFAULT NULL
          CHECK (primary_link_key IS NULL OR primary_link_key IN
            ('portfolio', 'linkedin', 'instagram', 'facebook', 'x', 'tiktok', 'youtube', 'github', 'discord', 'twitch', 'other', 'messenger', 'steam'));
        UPDATE my_cards SET primary_link_key = primary_link_platform WHERE primary_link_platform IS NOT NULL;
        PRAGMA user_version = 3;
      `);
    }
    if (currentVersion < 4) {
      await db.execAsync(`
        ALTER TABLE vault_qrs ADD COLUMN public_fingerprint TEXT DEFAULT NULL
          CHECK (is_sensitive = 0 OR public_fingerprint IS NULL);
        CREATE UNIQUE INDEX IF NOT EXISTS idx_vault_public_fingerprint ON vault_qrs (public_fingerprint);
        CREATE TABLE IF NOT EXISTS vault_image_files (uri TEXT PRIMARY KEY NOT NULL);
        UPDATE vault_qrs SET is_pinned = 0 WHERE id IN (
          SELECT id FROM vault_qrs WHERE is_pinned = 1 ORDER BY created_at DESC, id LIMIT -1 OFFSET 3
        );
        CREATE TRIGGER IF NOT EXISTS vault_pin_insert BEFORE INSERT ON vault_qrs
          WHEN NEW.is_pinned = 1 AND (SELECT count(*) FROM vault_qrs WHERE is_pinned = 1) >= 3
          BEGIN SELECT RAISE(ABORT, 'vault_pin_limit'); END;
        CREATE TRIGGER IF NOT EXISTS vault_pin_update BEFORE UPDATE OF is_pinned ON vault_qrs
          WHEN OLD.is_pinned = 0 AND NEW.is_pinned = 1
          AND (SELECT count(*) FROM vault_qrs WHERE is_pinned = 1) >= 3
          BEGIN SELECT RAISE(ABORT, 'vault_pin_limit'); END;
        PRAGMA user_version = 4;
      `);
    }
    if (currentVersion < 5) {
      await db.execAsync(`
        ALTER TABLE saved_contacts ADD COLUMN relationship_tag TEXT NOT NULL DEFAULT 'Personal'
          CHECK (relationship_tag IN ('Work', 'School', 'Personal', 'Gaming', 'Other'));
        ALTER TABLE saved_contacts ADD COLUMN vcard_details_json TEXT;
        ALTER TABLE saved_contacts ADD COLUMN search_key TEXT NOT NULL DEFAULT '';
        UPDATE saved_contacts SET relationship_tag = CASE
          WHEN category_tag IN ('Professional', 'Client', 'Lead') THEN 'Work'
          ELSE category_tag END;
      `);
      const contacts = await db.getAllAsync<{
        id: string; full_name: string; relationship_tag: string; note: string | null; socials_json: string | null;
      }>('SELECT id, full_name, relationship_tag, note, socials_json FROM saved_contacts');
      for (const row of contacts) {
        await db.runAsync('UPDATE saved_contacts SET search_key = ? WHERE id = ?',
          [contactSearchKey(row.full_name, row.relationship_tag, row.note, row.socials_json), row.id]);
      }
      await db.execAsync('PRAGMA user_version = 5;');
    }
    if (currentVersion < 6) {
      await db.execAsync(`
        ALTER TABLE vault_qrs ADD COLUMN payment_brand TEXT DEFAULT NULL
          CHECK (payment_brand IS NULL OR (category = 'payment' AND payment_brand IN ('gcash', 'gotyme')));
        PRAGMA user_version = 6;
      `);
    }
    if (currentVersion < 7) {
      await db.execAsync(`
        ALTER TABLE vault_qrs RENAME COLUMN payment_brand TO previous_payment_brand;
        ALTER TABLE vault_qrs ADD COLUMN payment_brand TEXT DEFAULT NULL
          CHECK (payment_brand IS NULL OR (category = 'payment' AND payment_brand IN ('gcash', 'gotyme', 'maribank')));
        UPDATE vault_qrs SET payment_brand = previous_payment_brand WHERE previous_payment_brand IS NOT NULL;
        ALTER TABLE vault_qrs DROP COLUMN previous_payment_brand;
        PRAGMA user_version = 7;
      `);
    }
  });
}

export function asRepositoryError(error: unknown, operation: string): RepositoryError {
  if (error instanceof RepositoryError) return error;
  const message = error instanceof Error ? error.message : String(error);
  if (/UNIQUE constraint failed/i.test(message)) {
    return new RepositoryError('conflict', `${operation} conflicts with an existing record.`, { cause: error });
  }
  return new RepositoryError('database', `${operation} failed.`, { cause: error });
}
