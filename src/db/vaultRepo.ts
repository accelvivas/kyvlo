import type { SQLiteDatabase } from 'expo-sqlite';

import type { CreateVaultQrInput, UpdateVaultQrInput, VaultQr, VaultQrRow } from '../types/models';
import { assertId, assertStoredTimestamp, createId, qrCategory, storedBoolean, storedQrCategory, storedRenderType, text } from './validation';
import { expiredView, isPasswordWifi, isVaultKey, VaultError, type VaultSecurity } from './vaultSecrets';

// Serialize journal changes and collection across repository instances in this JS runtime.
let tail = Promise.resolve();
function serialize<T>(work: () => Promise<T>): Promise<T> {
  const result = tail.then(work);
  tail = result.then(() => undefined, () => undefined);
  return result;
}

const openViews = new Map<string, () => void>();

function metadata(row: VaultQrRow): VaultQr {
  return {
    id: assertId(row.id),
    title: row.is_sensitive === 1 ? 'Protected QR' : text(row.title, 'title'),
    category: storedQrCategory(row.category),
    renderType: storedRenderType(row.render_type),
    imageUri: row.is_sensitive === 1 ? null : row.image_uri,
    isSensitive: storedBoolean(row.is_sensitive, 'is_sensitive'),
    isPinned: storedBoolean(row.is_pinned, 'is_pinned'),
    createdAt: assertStoredTimestamp(row.created_at, 'created_at'),
  };
}

async function shield<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof VaultError) throw error;
    throw new VaultError('database', 'The vault operation could not be completed.');
  }
}

function normalize(input: UpdateVaultQrInput, wasSensitive: boolean) {
  try {
    const category = qrCategory(input.category);
    const payload = text(input.renderType === 'vector' ? input.payload : input.decodedPayload, 'QR payload', 8192);
    if (!payload.trim()) throw new VaultError('invalid_input', 'Provide decoded QR content.');
    const sensitive = wasSensitive || input.isSensitive === true || isPasswordWifi(payload);
    if (input.renderType === 'image') {
      if (sensitive || category === 'payment' || category === 'wifi') {
        throw new VaultError('protected_image', 'Private screenshots cannot be saved securely. Import the decoded QR as a protected vector instead.');
      }
      const imageUri = text(input.imageUri, 'image URI');
      if (!imageUri.startsWith('file://')) throw new VaultError('invalid_input', 'Provide a local public image.');
      return { category, title: text(input.title, 'title'), sensitive, imageUri, payload: null, renderType: input.renderType };
    }
    if (input.renderType !== 'vector' || 'imageUri' in input) {
      throw new VaultError('invalid_input', 'Vector records cannot retain a source image.');
    }
    return {
      category,
      title: sensitive ? 'Protected QR' : text(input.title, 'title'),
      sensitive,
      imageUri: null,
      payload,
      renderType: input.renderType,
    };
  } catch (error) {
    if (error instanceof VaultError) throw error;
    throw new VaultError('invalid_input', 'The vault item contains invalid fields.');
  }
}

export type VaultRepository = ReturnType<typeof createVaultRepository>;

export function createVaultRepository(db: SQLiteDatabase, security: VaultSecurity) {
  async function row(id: string) {
    try {
      assertId(id);
    } catch {
      throw new VaultError('invalid_input', 'The vault ID is invalid.');
    }
    return db.getFirstAsync<VaultQrRow>('SELECT * FROM vault_qrs WHERE id = ?', id);
  }

  async function collect(key?: string) {
    const keys = await db.getAllAsync<{ key: string }>(
      `SELECT journal.key FROM vault_secret_keys AS journal
       WHERE (? IS NULL OR journal.key = ?)
         AND NOT EXISTS (SELECT 1 FROM vault_qrs WHERE payload_ref = journal.key)`,
      [key ?? null, key ?? null],
    );
    let pending = 0;
    for (const entry of keys) {
      try {
        if (!isVaultKey(entry.key)) throw new Error('Invalid journal key');
        await security.remove(entry.key);
        await db.runAsync('DELETE FROM vault_secret_keys WHERE key = ?', entry.key);
      } catch {
        pending++;
      }
    }
    return pending;
  }

  async function cleanupPending(key: string) {
    if (!isVaultKey(key)) return false;
    try {
      return (await collect(key)) > 0;
    } catch {
      return true;
    }
  }

  async function write(input: UpdateVaultQrInput, previous: VaultQrRow | null, signal?: AbortSignal, pinned = false) {
    const checkCancelled = () => {
      if (signal?.aborted) throw new VaultError('cancelled', 'The save was cancelled.');
    };
    checkCancelled();
    const data = normalize(input, previous?.is_sensitive === 1);
    const id = previous?.id ?? createId('vault');
    const key = data.payload === null ? null : `vault_secret_${id}.${createId('vault')}`;
    const saved: VaultQrRow = {
      id,
      title: data.title,
      category: data.category,
      render_type: data.renderType,
      payload_ref: key ?? `vault_image_${id}`,
      image_uri: data.imageUri,
      is_sensitive: data.sensitive ? 1 : 0,
      is_pinned: previous?.is_pinned ?? (pinned ? 1 : 0),
      created_at: previous?.created_at ?? new Date().toISOString(),
    };
    if (key && data.payload !== null) {
      if (!isVaultKey(key)) throw new VaultError('invalid_input', 'This item cannot be assigned a secure key.');
      await db.runAsync('INSERT INTO vault_secret_keys (key) VALUES (?)', key);
      try {
        await security.write(key, data.payload);
      } catch {
        if (await cleanupPending(key)) {
          throw new VaultError('cleanup_pending', 'The item was not saved. Secure storage cleanup is pending.');
        }
        throw new VaultError('storage', 'Secure storage could not save this QR.');
      }
    }
    try {
      checkCancelled();
      if (previous) {
        const result = await db.runAsync(
          'UPDATE vault_qrs SET title = ?, category = ?, render_type = ?, payload_ref = ?, image_uri = ?, is_sensitive = ? WHERE id = ?',
          [saved.title, saved.category, saved.render_type, saved.payload_ref, saved.image_uri, saved.is_sensitive, id],
        );
        if (result.changes !== 1) throw new VaultError('not_found', 'The vault item no longer exists.');
      } else {
        await db.runAsync(
          `INSERT INTO vault_qrs (id, title, category, render_type, payload_ref, image_uri, is_sensitive, is_pinned, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [id, saved.title, saved.category, saved.render_type, saved.payload_ref, saved.image_uri, saved.is_sensitive, saved.is_pinned, saved.created_at],
        );
      }
    } catch (error) {
      if (key && await cleanupPending(key)) {
        throw new VaultError('cleanup_pending', 'The save failed. Secure storage cleanup is pending.');
      }
      throw error;
    }
    return { item: metadata(saved), cleanupPending: previous ? await cleanupPending(previous.payload_ref) : false };
  }

  async function readPayload(entry: VaultQrRow): Promise<string> {
    const key = entry.payload_ref;
    let value: string | null = null;
    if (entry.render_type === 'vector' && isVaultKey(key) && key.startsWith(`vault_secret_${entry.id}.`)) {
      try {
        value = await security.read(key);
      } catch {
        // Native errors may contain details that should never leave this boundary.
      }
    }
    if (!value?.trim()) {
      throw new VaultError('secret_unavailable', 'This QR payload is unavailable. Delete the item and recreate it from the original.');
    }
    return value;
  }

  async function getSecret(id: string, signal: AbortSignal, present: (payload: string | null) => void) {
    return shield(async () => {
      if (signal.aborted || !security.foreground()) throw expiredView();
      const entry = await row(id);
      if (!entry || entry.is_sensitive !== 1) throw new VaultError('not_found', 'Protected QR not found.');
      if (signal.aborted || !security.foreground()) throw expiredView();
      if (openViews.size) throw new VaultError('authentication_denied', 'Close the current protected view first.');

      let closed = false;
      let authenticating = true;
      let showing = false;
      const close = () => {
        if (closed) return;
        closed = true;
        signal.removeEventListener('abort', close);
        unsubscribe();
        openViews.delete(id);
        if (showing) {
          try { present(null); } catch { /* Never propagate renderer errors containing payloads. */ }
        }
      };
      const unsubscribe = security.onAppState((state) => {
        // An iOS system prompt can temporarily make the app inactive.
        if (state === 'background' || (!authenticating && state !== 'active')) close();
      });
      openViews.set(id, close);
      signal.addEventListener('abort', close, { once: true });
      try {
        const authenticated = await security.authenticate().catch(() => false);
        authenticating = false;
        if (closed || signal.aborted || !security.foreground()) throw expiredView();
        if (!authenticated) throw new VaultError('authentication_denied', 'Device authentication was not completed.');
        await serialize(async () => {
          const current = await row(id);
          if (!current || current.payload_ref !== entry.payload_ref || current.is_sensitive !== 1) throw expiredView();
          if (closed || !security.foreground()) throw expiredView();
          const payload = await readPayload(current);
          if (closed || !security.foreground()) throw expiredView();
          showing = true;
          try {
            present(payload);
          } catch {
            throw new VaultError('view_expired', 'The protected view could not display this QR.');
          }
        });
      } catch (error) {
        close();
        throw error;
      }
    });
  }

  return Object.freeze({
    create: (input: CreateVaultQrInput, signal?: AbortSignal) => shield(() => serialize(async () => (
      await write(input, null, signal, input.isPinned === true)
    ).item)),
    update: (id: string, input: UpdateVaultQrInput, signal?: AbortSignal) => shield(() => serialize(async () => {
      const previous = await row(id);
      if (!previous) throw new VaultError('not_found', 'Vault item not found.');
      openViews.get(id)?.();
      return write(input, previous, signal);
    })),
    list: () => shield(async () => (await db.getAllAsync<VaultQrRow>(
      'SELECT * FROM vault_qrs ORDER BY is_pinned DESC, created_at DESC, id',
    )).map(metadata)),
    search: (query: string) => shield(async () => (await db.getAllAsync<VaultQrRow>(
      'SELECT * FROM vault_qrs WHERE instr(lower(title), lower(?)) > 0 ORDER BY is_pinned DESC, created_at DESC, id',
      text(query, 'search query', 256),
    )).map(metadata)),
    get: (id: string) => shield(async () => {
      const entry = await row(id);
      return entry ? metadata(entry) : null;
    }),
    getSecret,
    getPublicPayload: (id: string) => shield(() => serialize(async () => {
      const entry = await row(id);
      if (!entry || entry.is_sensitive !== 0) throw new VaultError('authentication_denied', 'Public QR access is unavailable.');
      const payload = await readPayload(entry);
      if (isPasswordWifi(payload)) throw new VaultError('authentication_denied', 'This QR requires protected storage.');
      return payload;
    })),
    updatePin: (id: string, isPinned: boolean) => shield(() => serialize(async () => {
      const entry = await row(id);
      if (!entry) throw new VaultError('not_found', 'Vault item not found.');
      if (typeof isPinned !== 'boolean') throw new VaultError('invalid_input', 'Pin state must be true or false.');
      await db.runAsync('UPDATE vault_qrs SET is_pinned = ? WHERE id = ?', [isPinned ? 1 : 0, id]);
      return metadata({ ...entry, is_pinned: isPinned ? 1 : 0 });
    })),
    delete: (id: string) => shield(() => serialize(async () => {
      const entry = await row(id);
      if (!entry) throw new VaultError('not_found', 'Vault item not found.');
      openViews.get(id)?.();
      await db.runAsync('DELETE FROM vault_qrs WHERE id = ?', id);
      return { cleanupPending: await cleanupPending(entry.payload_ref) };
    })),
    cleanupOrphans: () => shield(() => serialize(() => collect())),
  });
}
