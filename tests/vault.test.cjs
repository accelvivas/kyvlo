const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { test } = require('node:test');
const ts = require('typescript');

require.extensions['.ts'] = (module, filename) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  module._compile(outputText, filename);
};

const { migrateDatabase } = require('../src/db/client.ts');
const { createVaultRepository } = require('../src/db/vaultRepo.ts');
const { isPasswordWifi } = require('../src/db/vaultSecrets.ts');

const sample = String.raw` WIFI:T:WPA;S:Test\;Network;P:demo\;value;;`;
const input = { renderType: 'vector', category: 'wifi', title: sample, payload: sample, isSensitive: false };

async function fixture(t, filename = ':memory:') {
  const sql = new DatabaseSync(filename);
  t.after(() => { if (sql.isOpen) sql.close(); });
  const db = {
    async execAsync(query) { sql.exec(query); },
    async withTransactionAsync(work) {
      sql.exec('BEGIN');
      try { await work(); sql.exec('COMMIT'); } catch (error) { sql.exec('ROLLBACK'); throw error; }
    },
    async runAsync(query, args) { return sql.prepare(query).run(...(Array.isArray(args) ? args : [args])); },
    async getFirstAsync(query, ...args) { return sql.prepare(query).get(...args) ?? null; },
    async getAllAsync(query, args = []) { return sql.prepare(query).all(...(Array.isArray(args) ? args : [args])); },
  };
  await migrateDatabase(db);
  const values = new Map();
  const listeners = new Set();
  let state = 'active';
  const security = {
    async write(key, value) { values.set(key, value); },
    async read(key) { return values.get(key) ?? null; },
    async remove(key) { values.delete(key); },
    async authenticate() { return true; },
    foreground: () => state === 'active',
    onAppState(listener) { listeners.add(listener); return () => listeners.delete(listener); },
  };
  return {
    sql, db, values, security, repo: createVaultRepository(db, security),
    transition(next) { state = next; listeners.forEach((listener) => listener(next)); },
  };
}

test('classifies password-bearing Wi-Fi, including escaped delimiters', () => {
  assert.ok(isPasswordWifi(sample));
  assert.ok(isPasswordWifi('wifi:T:WPA;P: ;;'));
  assert.ok(isPasswordWifi('wifi:T:WPA;P: '));
  assert.ok(!isPasswordWifi(String.raw`WIFI:S:Test\;P:network-name;P:;;`));
});

test('v1 upgrade adds the journal and preserves existing rows', async (t) => {
  const { sql, db } = await fixture(t);
  sql.exec("DROP TABLE vault_secret_keys; ALTER TABLE my_cards DROP COLUMN primary_link_key; PRAGMA user_version = 1; UPDATE my_cards SET title = 'Keep' WHERE sort_order = 0");
  await migrateDatabase(db);
  await migrateDatabase(db);
  assert.equal(sql.prepare('PRAGMA user_version').get().user_version, 3);
  assert.equal(sql.prepare('SELECT title FROM my_cards WHERE sort_order = 0').get().title, 'Keep');
  assert.equal(sql.prepare('SELECT count(*) AS total FROM vault_secret_keys').get().total, 0);
});

test('saves opaque metadata and revokes the authenticated display on background and navigation', async (t) => {
  const { repo, sql, transition } = await fixture(t);
  const saved = await repo.create(input);
  const persisted = sql.prepare('SELECT * FROM vault_qrs').get();
  assert.equal(saved.isSensitive, true);
  assert.equal(saved.title, 'Protected QR');
  assert.match(persisted.payload_ref, /^vault_secret_/);
  assert.ok(!JSON.stringify(persisted).includes(sample.trim()));
  assert.equal((await repo.search('protected')).length, 1);
  assert.equal((await repo.search(sample.trim())).length, 0);
  await assert.rejects(repo.getPublicPayload(saved.id), { code: 'authentication_denied' });
  let displayed;
  const show = (value) => { displayed = value; };
  await repo.getSecret(saved.id, new AbortController().signal, show);
  assert.ok(displayed === sample);
  transition('inactive');
  assert.equal(displayed, null);
  transition('active');
  assert.equal(displayed, null);
  const navigation = new AbortController();
  await repo.getSecret(saved.id, navigation.signal, show);
  navigation.abort();
  assert.equal(displayed, null);
});

test('denies cancelled authentication, background during unlock, and invalidated keys', async (t) => {
  const { repo, security, transition } = await fixture(t);
  const { id } = await repo.create(input);
  const signal = new AbortController().signal;
  const present = () => assert.fail('Payload was presented');
  security.authenticate = async () => false;
  await assert.rejects(repo.getSecret(id, signal, present), { code: 'authentication_denied' });
  security.authenticate = async () => { transition('background'); transition('active'); return true; };
  await assert.rejects(repo.getSecret(id, signal, present), { code: 'view_expired' });
  security.authenticate = async () => true;
  security.read = async () => { throw new Error(sample); };
  await assert.rejects(repo.getSecret(id, signal, present), (error) =>
    error.code === 'secret_unavailable' && error.cause === undefined && !error.message.includes(sample));
});

test('rejects protected images and keeps sensitivity on replacement', async (t) => {
  const { repo, values } = await fixture(t);
  const image = { renderType: 'image', category: 'other', title: 'Private', imageUri: 'file:///fixture.png', decodedPayload: sample };
  await assert.rejects(repo.create(image), { code: 'protected_image' });
  await assert.rejects(repo.create({ ...image, category: 'payment', decodedPayload: 'example' }), { code: 'protected_image' });
  const { id } = await repo.create({ ...input, payload: 'public QR' });
  assert.equal(await repo.getPublicPayload(id), 'public QR');
  assert.equal((await repo.update(id, input)).item.isSensitive, true);
  assert.equal((await repo.update(id, { ...input, payload: 'replacement' })).item.isSensitive, true);
  assert.equal(values.size, 1);
});

test('compensates for native write failure, cancelled save, and SQLite write failure', async (t) => {
  const { repo, sql, security, values } = await fixture(t);
  const write = security.write;
  security.write = async (...args) => { await write(...args); throw new Error(sample); };
  await assert.rejects(repo.create(input), { code: 'storage' });
  const cancel = new AbortController();
  security.write = async (...args) => { await write(...args); cancel.abort(); };
  await assert.rejects(repo.create(input, cancel.signal), { code: 'cancelled' });
  security.write = write;
  sql.exec("CREATE TRIGGER deny_insert BEFORE INSERT ON vault_qrs BEGIN SELECT RAISE(ABORT, 'fixture'); END");
  await assert.rejects(repo.create(input), { code: 'database' });
  assert.equal(values.size, 0);
  assert.equal(sql.prepare('SELECT count(*) AS total FROM vault_secret_keys').get().total, 0);
});

test('failed replacement keeps the prior key and cleanup skips referenced keys', async (t) => {
  const { repo, sql, values, security } = await fixture(t);
  const { id } = await repo.create(input);
  const { payload_ref: original } = sql.prepare('SELECT payload_ref FROM vault_qrs').get();
  sql.exec("CREATE TRIGGER deny_update BEFORE UPDATE ON vault_qrs BEGIN SELECT RAISE(ABORT, 'fixture'); END");
  const remove = security.remove;
  security.remove = async () => { throw new Error('fixture'); };
  await assert.rejects(repo.update(id, { ...input, payload: 'replacement' }), { code: 'cleanup_pending' });
  assert.equal(values.size, 2);
  security.remove = remove;
  assert.equal(await repo.cleanupOrphans(), 0);
  assert.equal(values.size, 1);
  assert.ok(values.get(original) === sample);
});

test('reopens metadata, denies a missing key, and retries delete cleanup after failure', async (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'kyvlo-vault-'));
  const filename = path.join(folder, 'vault.db');
  const first = await fixture(t, filename);
  const { id } = await first.repo.create(input);
  first.sql.close();
  const second = await fixture(t, filename);
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  assert.equal((await second.repo.get(id)).isSensitive, true);
  await assert.rejects(second.repo.getSecret(id, new AbortController().signal, () => {
    assert.fail('Missing secret reached the renderer');
  }), { code: 'secret_unavailable' });
  const originalRemove = second.security.remove;
  second.security.remove = async () => { throw new Error('fixture'); };
  assert.equal((await second.repo.delete(id)).cleanupPending, true);
  assert.equal(await second.repo.get(id), null);
  assert.equal(await second.repo.cleanupOrphans(), 1);
  second.security.remove = originalRemove;
  assert.equal(await second.repo.cleanupOrphans(), 0);
  assert.equal(second.sql.prepare('SELECT count(*) AS total FROM vault_secret_keys').get().total, 0);
});
