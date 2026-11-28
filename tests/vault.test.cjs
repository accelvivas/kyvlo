const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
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

const { DATABASE_VERSION, migrateDatabase } = require('../src/db/client.ts');
const { createVaultRepository } = require('../src/db/vaultRepo.ts');
const { isPasswordWifi, VaultError } = require('../src/db/vaultSecrets.ts');
const { decodedGalleryQr, prepareVaultDraft } = require('../src/utils/vaultDraft.ts');
const { partitionVaultRows } = require('../src/utils/vaultPolicy.ts');

const sample = String.raw` WIFI:T:WPA;S:Test\;Network;P:demo\;value;;`;
const input = { renderType: 'vector', category: 'wifi', title: sample, payload: sample, isSensitive: false };

async function fixture(t, filename = ':memory:', storage) {
  const sql = new DatabaseSync(filename);
  t.after(() => { if (sql.isOpen) sql.close(); });
  const db = {
    async execAsync(query) { sql.exec(query); },
    async withTransactionAsync(work) {
      sql.exec('BEGIN');
      try { await work(); sql.exec('COMMIT'); } catch (error) { sql.exec('ROLLBACK'); throw error; }
    },
    async runAsync(query, args) { return sql.prepare(query).run(...(Array.isArray(args) ? args : [args])); },
    async getFirstAsync(query, ...args) {
      return sql.prepare(query).get(...(Array.isArray(args[0]) ? args[0] : args)) ?? null;
    },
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
    sql, db, values, security, repo: createVaultRepository(db, security, storage),
    transition(next) { state = next; listeners.forEach((listener) => listener(next)); },
  };
}

const publicText = (value) => ({ renderType: 'vector', title: 'Public QR', category: 'other', payload: value });
const image = { renderType: 'image', category: 'other', title: 'Public original', sourceUri: 'file:///picker/screenshot.png',
  decodedPayload: 'https://example.test/public', publicConfirmed: true };
const { isVaultPickerImage, managedVaultImageName } = require('../src/utils/vaultImagePaths.ts');
const { selectVaultCollection, vaultSummary } = require('../src/utils/vaultCollection.ts');

test('Vault list and search fetch only presentation metadata from SQLite', async (t) => {
  const { db, repo, security } = await fixture(t);
  const saved = await repo.create({ ...publicText('synthetic secret'), title: 'Signed fixture', category: 'payment' });
  const keys = [];
  const reader = createVaultRepository({ ...db, async getAllAsync(query, params) {
    const rows = await db.getAllAsync(query, params);
    keys.push(Object.keys(rows[0]));
    return rows;
  } }, security);
  assert.deepEqual(await reader.list(), [saved]);
  assert.deepEqual(await reader.search('signed'), [saved]);
  for (const columns of keys) {
    assert.equal(columns.length, 9);
    assert.ok(!columns.includes('payload_ref') && !columns.includes('public_fingerprint'));
  }
});

test('an unavailable database stops startup before any migration writes', async () => {
  let enteredTransaction = false;
  await assert.rejects(migrateDatabase({
    execAsync: async () => {},
    getFirstAsync: async () => { throw new Error('fixture database unavailable'); },
    withTransactionAsync: async () => { enteredTransaction = true; },
  }), /fixture database unavailable/);
  assert.equal(enteredTransaction, false);
});

test('a failed v6 migration rolls back its schema change and can be retried', async (t) => {
  const { db, sql, repo } = await fixture(t);
  const saved = await repo.create({ ...publicText('offline payment'), category: 'payment', title: 'GCash' });
  sql.exec('ALTER TABLE vault_qrs DROP COLUMN payment_brand; PRAGMA user_version = 5;');
  const version = () => sql.prepare('PRAGMA user_version').get().user_version;
  const failedDb = { ...db, async execAsync(query) {
    if (query.includes('ADD COLUMN payment_brand')) {
      await db.execAsync(query.split('PRAGMA user_version')[0]);
      throw new Error('fixture migration write failed');
    }
    await db.execAsync(query);
  } };
  await assert.rejects(migrateDatabase(failedDb), /fixture migration write failed/);
  assert.equal(version(), 5);
  assert.equal(sql.prepare('PRAGMA table_info(vault_qrs)').all().some((column) => column.name === 'payment_brand'), false);
  await migrateDatabase(db);
  assert.equal(version(), DATABASE_VERSION);
  assert.deepEqual(await repo.get(saved.id), saved);
});

test('missing Vault rows produce a not-found result without opening protected storage', async (t) => {
  const { db, security } = await fixture(t);
  let touchedSecurity = false;
  const markAccess = async () => { touchedSecurity = true; return null; };
  const repo = createVaultRepository(db, { ...security, read: markAccess, authenticate: markAccess });
  const id = 'missing-vault-entry';
  assert.equal(await repo.get(id), null);
  await assert.rejects(repo.updatePin(id, true), { code: 'not_found' });
  await assert.rejects(repo.getPublicPayload(id), { code: 'authentication_denied' });
  assert.equal(touchedSecurity, false);
});

test('payment logo is explicitly assigned and leaves the protected record intact', async (t) => {
  const { db, repo, sql } = await fixture(t);
  const item = await repo.create({ ...publicText('opaque payment'), title: 'GCash', category: 'payment' });
  assert.equal(item.paymentBrand, undefined);
  const read = () => sql.prepare('SELECT payload_ref, title, is_sensitive FROM vault_qrs WHERE id = ?').get(item.id);
  const before = read();
  await repo.setPaymentBrand(item.id, 'gcash');
  assert.equal(vaultSummary((await repo.list())[0]).paymentBrand, 'gcash');
  sql.exec(`ALTER TABLE vault_qrs DROP COLUMN payment_brand;
    ALTER TABLE vault_qrs ADD COLUMN payment_brand TEXT
      CHECK (payment_brand IS NULL OR (category = 'payment' AND payment_brand IN ('gcash', 'gotyme')));
    UPDATE vault_qrs SET payment_brand = 'gcash'; PRAGMA user_version = 6;`);
  await migrateDatabase(db);
  assert.equal((await repo.get(item.id)).paymentBrand, 'gcash');
  await repo.setPaymentBrand(item.id, 'maribank');
  assert.equal((await repo.get(item.id)).paymentBrand, 'maribank');
  assert.deepEqual(read(), before);
  await assert.rejects(repo.getPublicPayload(item.id), { code: 'authentication_denied' });
  await repo.setPaymentBrand(item.id, null);
  assert.equal((await repo.get(item.id)).paymentBrand, undefined);
  const other = await repo.create(publicText('another record'));
  await assert.rejects(repo.setPaymentBrand(other.id, 'gotyme'), { code: 'invalid_input' });
});

test('Vault filters and title search include matching pins once and expose metadata only', () => {
  const rows = [
    { id: 'pay', title: 'Élan Pay', category: 'payment', isPinned: true, isSensitive: true },
    { id: 'wifi', title: 'Wi-Fi', category: 'wifi', isPinned: true, isSensitive: true },
    { id: 'loyalty', title: 'Wallet ID', category: 'loyalty', isPinned: false, isSensitive: true },
    { id: 'image', title: 'Screenshot', category: 'other', isPinned: false, isSensitive: false },
  ].map((record) => vaultSummary({ ...record, renderType: 'vector', imageUri: 'file:///private.png', payload: 'private' }));
  const ids = (collection) => [...collection.pinned, ...collection.items].map(({ id }) => id);
  assert.deepEqual(ids(selectVaultCollection(rows, 'all', '')), ['pay', 'wifi', 'loyalty', 'image']);
  for (const row of rows) assert.deepEqual(ids(selectVaultCollection(rows, row.category, '')), [row.id]);
  assert.deepEqual(ids(selectVaultCollection(rows, 'payment', '  e\u0301lan  ')), ['pay']);
  assert.deepEqual(ids(selectVaultCollection(rows, 'wifi', 'Élan')), []);
  assert.deepEqual(ids(selectVaultCollection(rows, 'all', 'private')), []);
  assert.deepEqual(Object.keys(rows[0]), ['id', 'title', 'category', 'isPinned', 'isSensitive', 'renderType']);
});

test('confines image copy and deletion paths to exact app-owned directories', () => {
  const cache = 'file:///app/cache/';
  const store = 'file:///app/documents/kyvlo-vault-images/';
  const picker = '61ea96a0-8437-4d7b-9212-66eef52e2f8d.png';
  assert.equal(isVaultPickerImage(cache + 'ImagePicker/' + picker, cache), true);
  assert.equal(managedVaultImageName(store + 'vault-id.png', store), 'vault-id.png');
  for (const path of ['../', '%2e%2e/', 'nested/', 'ImagePicker/../', 'ImagePicker%2f']) {
    assert.equal(isVaultPickerImage(cache + path + picker, cache), false);
    assert.equal(managedVaultImageName(store + path + 'vault-id.png', store), null);
  }
  assert.equal(isVaultPickerImage('content://provider/' + picker, cache), false);
  assert.equal(managedVaultImageName('file:///other/vault-id.png', store), null);
});

function mockStorage() {
  const files = new Set();
  const calls = [];
  const flags = { removeFails: false, lowDisk: false, copyFails: false, inspectError: null };
  return {
    files, calls, flags,
    async digest(value) {
      calls.push('digest');
      return createHash('sha256').update(value).digest('hex');
    },
    storageFiles: {
      async plan(_source, id) {
        calls.push('plan');
        if (flags.inspectError) throw new VaultError(flags.inspectError, 'Invalid image fixture.');
        const uri = 'file:///documents/kyvlo-vault-images/' + id + '.png';
        return {
          uri,
          async fingerprint() { return 'same-test-image'; },
          async copy() {
            if (flags.lowDisk) throw new VaultError('disk_space', 'Insufficient test space.');
            files.add(uri);
            if (flags.copyFails) throw new Error('Partial copy');
          },
        };
      },
      async remove(uri) {
        if (flags.removeFails) throw new Error('Test removal error');
        files.delete(uri);
      },
    },
  };
}

test('Wi-Fi, text and gallery form contracts handle protected, empty and ambiguous inputs', () => {
  const base = { title: 'Test', category: 'other', protected: false };
  const protectedWifi = prepareVaultDraft({ ...base, content: {
    kind: 'wifi', network: { ssid: 'Cafe;Guest', security: 'WPA2', password: 'test', hidden: true },
  } });
  assert.equal(protectedWifi.status, 'VALID');
  assert.equal(protectedWifi.value.category, 'wifi');
  assert.equal(protectedWifi.value.isSensitive, true);
  assert.equal(prepareVaultDraft({ ...base, content: { kind: 'wifi', network: { ssid: 'Open', security: 'nopass' } } }).value.isSensitive, false);
  assert.equal(prepareVaultDraft({ ...base, content: { kind: 'text', payload: '' } }).field, 'payload');
  assert.equal(prepareVaultDraft({ ...base, content: { kind: 'text', payload: '😀'.repeat(260) } }).status, 'OVER_LIMIT');
  assert.equal(decodedGalleryQr([]).kind, 'none');
  assert.equal(decodedGalleryQr([{ type: 'qr', data: 'one' }]).kind, 'one');
  assert.equal(decodedGalleryQr([{ type: 'qr', data: 'one' }, { type: 'qr', data: 'two' }]).kind, 'multiple');
  const gallery = { kind: 'gallery', choice: { kind: 'none', uri: image.sourceUri }, mode: 'image', publicConfirmed: false };
  assert.equal(prepareVaultDraft({ ...base, content: gallery }).status, 'DANGEROUS');
  assert.equal(prepareVaultDraft({ ...base, content: { ...gallery, publicConfirmed: true } }).status, 'DANGEROUS');
  assert.equal(prepareVaultDraft({ ...base, category: 'payment', content: { ...gallery, publicConfirmed: true } }).status, 'DANGEROUS');
  assert.equal(prepareVaultDraft({ ...base, category: 'payment', content: { ...gallery, publicConfirmed: true,
    choice: { ...gallery.choice, kind: 'one', payload: 'https://merchant.example/pay' } } }).status, 'DANGEROUS');
  assert.equal(prepareVaultDraft({ ...base, content: { ...gallery, publicConfirmed: true,
    choice: { ...gallery.choice, kind: 'one', payload: sample } } }).status, 'DANGEROUS');
});

test('pinning is capped during rapid writes and persists across restart without stale references', async (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'kyvlo-vault-pins-'));
  const filename = path.join(folder, 'pins.db');
  const first = await fixture(t, filename);
  const rows = await Promise.all(Array.from({ length: 4 }, (_, i) => first.repo.create(publicText('pin-test-' + i))));
  const settled = await Promise.allSettled(rows.map(({ id }) => first.repo.updatePin(id, true)));
  assert.equal(settled.filter(({ status }) => status === 'fulfilled').length, 3);
  assert.equal(settled[3].reason.code, 'pin_limit');
  assert.equal(settled[3].reason.message, 'You can pin up to 3 codes.');
  assert.throws(() => first.sql.prepare('UPDATE vault_qrs SET is_pinned = 1 WHERE id = ?').run(rows[3].id), /vault_pin_limit/);
  await assert.rejects(first.repo.create({ ...publicText('create pinned'), isPinned: true }), { code: 'pin_limit' });
  await first.repo.updatePin(rows[0].id, false);
  await first.repo.updatePin(rows[3].id, true);
  await first.repo.delete(rows[1].id);
  first.sql.close();
  const second = await fixture(t, filename);
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const ordered = await second.repo.list();
  assert.deepEqual(ordered.map(({ isPinned }) => isPinned), [true, true, false]);
  assert.equal(ordered.some(({ id }) => id === rows[1].id), false);
});

test('list partitioning handles 0 to 150 records without repeating pinned shortcuts', () => {
  for (const count of [0, 1, 15, 20, 100, 150]) {
    const rows = Array.from({ length: count }, (_, index) => ({
      id: 'row-' + index, isPinned: index < 4, category: index % 2 ? 'wifi' : 'other',
    }));
    const all = partitionVaultRows(rows, 'all');
    assert.equal(all.pinned.length, Math.min(3, count));
    assert.equal(all.items.length + all.pinned.length, count);
    const wifi = partitionVaultRows(rows, 'wifi');
    assert.deepEqual(wifi.pinned, all.pinned);
    assert.ok(wifi.items.every(({ category, id }) => category === 'wifi' && !all.pinned.some((entry) => entry.id === id)));
  }
});

test('public duplicates suggest an existing item and protected content has no fingerprint', async (t) => {
  const adapter = mockStorage();
  const { repo, sql } = await fixture(t, ':memory:', { digest: adapter.digest, files: adapter.storageFiles });
  const saved = await repo.create(publicText('same public payload'));
  await assert.rejects(repo.create({ ...publicText('same public payload'), title: 'Another name' }), { code: 'duplicate', itemId: saved.id });
  const protectedItem = await repo.create(input);
  const metadata = sql.prepare('SELECT title, public_fingerprint, image_uri FROM vault_qrs WHERE id = ?').get(protectedItem.id);
  assert.equal(metadata.title, 'Protected QR');
  assert.equal(metadata.public_fingerprint, null);
  assert.equal(metadata.image_uri, null);
  assert.equal(adapter.calls.filter((call) => call === 'digest').length, 2);
});

test('preserves a custom payment title on a protected QR and keeps the payload private', async (t) => {
  const { repo, sql } = await fixture(t);
  const payload = '0002011GCASH-TEST-ONLY';
  const saved = await repo.create({ renderType: 'vector', title: 'GCash', category: 'payment', payload });
  assert.equal(saved.isSensitive, true);
  assert.equal(saved.title, 'GCash');
  assert.equal((await repo.get(saved.id)).title, 'GCash');
  assert.equal((await repo.search('gcash'))[0].id, saved.id);
  const row = sql.prepare('SELECT * FROM vault_qrs WHERE id = ?').get(saved.id);
  assert.match(row.payload_ref, /^vault_secret_/);
  assert.ok(!JSON.stringify(row).includes(payload));
});

test('image rollback and deletion journal retry failures without touching protected originals', async (t) => {
  const adapter = mockStorage();
  const { repo, sql } = await fixture(t, ':memory:', { digest: adapter.digest, files: adapter.storageFiles });
  const journalCount = () => sql.prepare('SELECT count(*) AS total FROM vault_image_files').get().total;
  await assert.rejects(repo.create({ ...image, decodedPayload: sample }), { code: 'protected_image' });
  await assert.rejects(repo.create({ ...image, decodedPayload: undefined }), { code: 'protected_image' });
  await assert.rejects(repo.create({ ...image, category: 'loyalty' }), { code: 'protected_image' });
  await assert.rejects(repo.create({ ...image, category: 'payment' }), { code: 'protected_image' });
  await assert.rejects(repo.create({ ...image, decodedPayload: 'https://paypal.me/fixture' }), { code: 'protected_image' });
  await assert.rejects(repo.create({ ...image, publicConfirmed: false }), { code: 'protected_image' });
  assert.deepEqual(adapter.calls, []);
  for (const code of ['image_unavailable', 'image_too_large']) {
    adapter.flags.inspectError = code;
    await assert.rejects(repo.create(image), { code });
    assert.equal(journalCount(), 0);
  }
  adapter.flags.inspectError = null;
  adapter.flags.lowDisk = true;
  await assert.rejects(repo.create(image), { code: 'disk_space' });
  assert.equal(journalCount(), 0);
  adapter.flags.lowDisk = false;
  adapter.flags.copyFails = true;
  await assert.rejects(repo.create(image), { code: 'storage' });
  assert.equal(adapter.files.size, 0);
  adapter.flags.copyFails = false;
  sql.exec("CREATE TRIGGER deny_image BEFORE INSERT ON vault_qrs BEGIN SELECT RAISE(ABORT, 'fixture'); END");
  await assert.rejects(repo.create(image), { code: 'database' });
  assert.equal(adapter.files.size, 0);
  assert.equal(journalCount(), 0);
  sql.exec('DROP TRIGGER deny_image');
  const saved = await repo.create(image);
  assert.match(saved.imageUri, /^file:\/\/\/documents\/kyvlo-vault-images\//);
  assert.equal(journalCount(), 1);
  await assert.rejects(repo.create(image), { code: 'duplicate', itemId: saved.id });
  assert.equal(await repo.cleanupOrphans(), 0);
  assert.equal(adapter.files.size, 1);
  adapter.flags.removeFails = true;
  assert.equal((await repo.delete(saved.id)).cleanupPending, true);
  assert.equal(await repo.get(saved.id), null);
  assert.equal(await repo.cleanupOrphans(), 1);
  adapter.flags.removeFails = false;
  assert.equal(await repo.cleanupOrphans(), 0);
  assert.equal(adapter.files.size, 0);
  assert.equal(journalCount(), 0);
});

test('protects loyalty values and tokenized links even if the caller turns protection off', async (t) => {
  const { repo, sql } = await fixture(t);
  for (const [category, payload] of [['loyalty', '123456789'], ['other', 'https://example.test/?token=TEST']]) {
    const saved = await repo.create({ ...publicText(payload), category, isSensitive: false });
    assert.equal(saved.isSensitive, true);
    assert.equal(sql.prepare('SELECT public_fingerprint FROM vault_qrs WHERE id = ?').get(saved.id).public_fingerprint, null);
    await assert.rejects(repo.getPublicPayload(saved.id), { code: 'authentication_denied' });
  }
});

test('redacts a Wi-Fi title containing the decoded password but retains a safe label', async (t) => {
  const { repo, sql } = await fixture(t);
  const payload = 'WIFI:T:WPA;S:Test;P:synthetic\\;secret;;';
  const secretTitle = await repo.create({ ...input, title: 'Wi-Fi synthetic;secret', payload });
  const publicTitle = await repo.create({ ...input, title: 'Home Wi-Fi', payload });
  assert.equal(secretTitle.title, 'Protected QR');
  assert.equal(publicTitle.title, 'Home Wi-Fi');
  assert.ok(!JSON.stringify(sql.prepare('SELECT * FROM vault_qrs').all()).includes('synthetic'));
});

test('classifies password-bearing Wi-Fi, including escaped delimiters', () => {
  assert.ok(isPasswordWifi(sample));
  assert.ok(isPasswordWifi('wifi:T:WPA;P: ;;'));
  assert.ok(isPasswordWifi('wifi:T:WPA;P: '));
  assert.ok(!isPasswordWifi(String.raw`WIFI:S:Test\;P:network-name;P:;;`));
});

test('an interrupted native prompt cannot lend its success to a rapid reopen or another protected item', async (t) => {
  const { repo, security } = await fixture(t);
  const first = await repo.create(input);
  const second = await repo.create(input);
  let finish;
  let started;
  const promptStarted = new Promise((resolve) => { started = resolve; });
  security.authenticate = () => new Promise((resolve) => { finish = resolve; started(); });
  const abort = new AbortController();
  const firstUnlock = repo.getSecret(first.id, abort.signal, () => assert.fail('Stale QR reached the viewer'));
  await promptStarted;
  abort.abort();
  await assert.rejects(repo.getSecret(second.id, new AbortController().signal, () => {}), { code: 'authentication_denied' });
  finish(true);
  await assert.rejects(firstUnlock, { code: 'view_expired' });
  const reopen = new AbortController();
  let freshPrompts = 0;
  security.authenticate = async () => { freshPrompts++; return true; };
  await repo.getSecret(second.id, reopen.signal, () => {});
  reopen.abort();
  assert.equal(freshPrompts, 1);
});

test('v1 upgrade adds the journal and preserves existing rows', async (t) => {
  const { sql, db } = await fixture(t);
  sql.exec("DROP TABLE vault_secret_keys; DROP INDEX idx_vault_public_fingerprint; ALTER TABLE vault_qrs DROP COLUMN public_fingerprint; ALTER TABLE my_cards DROP COLUMN primary_link_key; ALTER TABLE saved_contacts DROP COLUMN relationship_tag; ALTER TABLE saved_contacts DROP COLUMN vcard_details_json; ALTER TABLE saved_contacts DROP COLUMN search_key; ALTER TABLE vault_qrs DROP COLUMN payment_brand; PRAGMA user_version = 1; UPDATE my_cards SET title = 'Keep' WHERE sort_order = 0");
  await migrateDatabase(db);
  await migrateDatabase(db);
  assert.equal(sql.prepare('PRAGMA user_version').get().user_version, DATABASE_VERSION);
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
  const image = { renderType: 'image', category: 'other', title: 'Private', sourceUri: 'file:///fixture.png', decodedPayload: sample, publicConfirmed: true };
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
