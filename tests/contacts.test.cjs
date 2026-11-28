const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { test } = require('node:test');
const ts = require('typescript');

require.extensions['.ts'] = (module, filename) => {
  const source = fs.readFileSync(filename, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  module._compile(outputText, filename);
};

const { migrateDatabase } = require('../src/db/client.ts');
const { createContactsRepository, ContactDuplicateError } = require('../src/db/contactsRepo.ts');
const { classifyQr } = require('../src/utils/qrClassifier.ts');
const { contactDraft, contactFromVCard, contactSocialActions, exportContact, validateContact, webContactLink } = require('../src/utils/contactWallet.ts');
const { routeId } = require('../src/utils/routeId.ts');

function fixture(file = ':memory:') {
  const sql = new DatabaseSync(file);
  const db = {
    async execAsync(query) { sql.exec(query); },
    async withTransactionAsync(work) {
      sql.exec('BEGIN');
      try { await work(); sql.exec('COMMIT'); } catch (error) { sql.exec('ROLLBACK'); throw error; }
    },
    async runAsync(query, params) { return sql.prepare(query).run(...params); },
    async getFirstAsync(query, params = []) { return sql.prepare(query).get(...params) ?? null; },
    async getAllAsync(query, params = []) { return sql.prepare(query).all(...params); },
  };
  return { sql, db, repo: createContactsRepository(db) };
}

test('v4 upgrade retains legacy data and backfills searchable Unicode and relationship tags', async () => {
  const { sql, db, repo } = fixture();
  try {
    await migrateDatabase(db);
    sql.exec("ALTER TABLE saved_contacts DROP COLUMN relationship_tag; ALTER TABLE saved_contacts DROP COLUMN vcard_details_json; ALTER TABLE saved_contacts DROP COLUMN search_key; ALTER TABLE vault_qrs DROP COLUMN payment_brand; PRAGMA user_version = 4;");
    sql.prepare('INSERT INTO saved_contacts (id, full_name, category_tag, raw_payload, note, socials_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run('contact-legacy', 'Éva 李', 'Client', 'old payload', 'Archive', '[{"platform":"github","value":"evadev"}]', '2026-11-25T00:00:00.000Z');
    await migrateDatabase(db);
    await migrateDatabase(db);
    const record = await repo.get('contact-legacy');
    assert.equal(record.categoryTag, 'Work');
    assert.equal(record.rawPayload, 'old payload');
    assert.equal(record.note, 'Archive');
    assert.equal((await repo.directory('e\u0301VA', 'Work'))[0].id, record.id);
    assert.equal((await repo.directory('EVADEV')).length, 1);
    assert.equal((await repo.directory('Archive'))[0].context, 'Archive');
    assert.ok(!('raw_payload' in (await repo.directory())[0]));
    assert.equal(sql.prepare('SELECT category_tag FROM saved_contacts').get().category_tag, 'Client');
  } finally { sql.close(); }
});

test('malformed stored social JSON does not expose raw values or hide the contact', async () => {
  const { sql, db, repo } = fixture();
  try {
    await migrateDatabase(db);
    const created = await repo.create({ fullName: 'Sanitized fixture' });
    sql.prepare('UPDATE saved_contacts SET socials_json = ? WHERE id = ?').run('{"private":', created.id);
    const contact = await repo.get(created.id);
    assert.deepEqual(contact.socials, []);
    assert.deepEqual(contact.dataWarnings, ['socials_json']);
    assert.equal((await repo.directory('sanitized'))[0].id, created.id);
  } finally { sql.close(); }
});

test('CRUD, literal LIKE search, tag filters, and close/reopen preserve notes and optional values', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kyvlo-contacts-'));
  const file = path.join(dir, 'db.sqlite');
  let current = fixture(file);
  try {
    await migrateDatabase(current.db);
    assert.deepEqual(await current.repo.directory(), []);
    const note = 'met at 100%_lab\\desk\n' + '活動'.repeat(1800);
    const created = await current.repo.create({ fullName: '星 李', categoryTag: 'School', note });
    assert.equal(created.email, null);
    assert.equal(created.socials, null);
    assert.equal((await current.repo.directory('%_lab\\desk')).length, 1);
    assert.equal((await current.repo.directory('100xlab')).length, 0);
    assert.equal((await current.repo.directory("x' OR 1=1--")).length, 0);
    await current.repo.update(created.id, { subtitle: 'Robotics team', note: undefined, categoryTag: 'Gaming' });
    assert.deepEqual(await current.repo.directory('星', 'School'), []);
    current.sql.close();
    current = fixture(file);
    await migrateDatabase(current.db);
    assert.equal((await current.repo.directory('活動', 'Gaming'))[0].id, created.id);
    assert.equal((await current.repo.get(created.id)).note, note);
    await current.repo.update(created.id, { note: null });
    assert.equal((await current.repo.get(created.id)).note, null);
    assert.deepEqual(await current.repo.directory('活動'), []);
    await current.repo.delete(created.id);
    assert.equal(await current.repo.get(created.id), null);
    await assert.rejects(current.repo.update(created.id, { fullName: 'Stale' }), { code: 'not_found' });
    assert.equal(routeId(['missing', 'repeated']), null);
    assert.equal(routeId('a/b'), null);
  } finally {
    current.sql.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('directory returns compact results from an empty wallet through 1000 offline contacts', async () => {
  const { sql, db, repo } = fixture();
  try {
    await migrateDatabase(db);
    assert.deepEqual(await repo.directory(), []);
    for (const [start, end] of [[0, 3], [3, 50], [50, 100], [100, 500], [500, 1000]]) {
      for (let i = start; i < end; i++) {
        await repo.create({ fullName: 'Contact ' + String(i).padStart(4, '0'), categoryTag: i % 2 ? 'Work' : 'Personal' }, true);
      }
      const results = await repo.directory();
      assert.equal(results.length, end);
      assert.equal(results[0].full_name, 'Contact 0000');
      assert.equal((await repo.directory('contact', 'Work')).length, Math.floor(end / 2));
    }
  } finally { sql.close(); }
});

test('repeated scan saves serialize and require explicit keep-both, with no raw payload in new records', async () => {
  const { sql, db, repo } = fixture();
  try {
    await migrateDatabase(db);
    const input = { fullName: '同じ', phone: '+1 555 555 0101' };
    const attempts = await Promise.allSettled([repo.create(input), createContactsRepository(db).create({ ...input, phone: '+1-555-555-0101' })]);
    assert.equal(attempts[0].status, 'fulfilled');
    assert.equal(attempts[1].status, 'rejected');
    assert.ok(attempts[1].reason instanceof ContactDuplicateError);
    assert.equal(attempts[1].reason.existingId, attempts[0].value.id);
    assert.equal((await repo.directory()).length, 1);
    await repo.create(input, true);
    assert.equal((await repo.directory()).length, 2);
    await assert.rejects(repo.create({ fullName: 'Other', rawPayload: 'WIFI:T:WPA;S:Test;P:secret;;' }), { code: 'invalid_input' });
    await assert.rejects(repo.create({ fullName: 'Other', note: 'WIFI:T:WPA;S:Test;P:secret;;' }), { code: 'invalid_input' });
    await repo.create({ fullName: 'Same Name', socials: [{ platform: 'github', value: 'user-handle' }] });
    await assert.rejects(repo.create({ fullName: 'same name', socials: [{ platform: 'github', value: '@USER-HANDLE' }] }), ContactDuplicateError);
  } finally { sql.close(); }
});

test('scanner review preserves parsed details and text safely, validates edited values, and rejects malformed vCards', () => {
  const raw = 'BEGIN:VCARD\nVERSION:3.0\nN:李;星;;;\nFN:星 李\nTITLE:Designer\nTEL:+123456789\nTEL:+198765432\nEMAIL:one@example.com\nEMAIL:two@example.com\nURL:https://www.github.com/kyvlo\nURL:https://example.com/portfolio\nNOTE:Met offline\nEND:VCARD';
  const scanned = classifyQr(raw);
  assert.equal(scanned.status, 'VALID');
  assert.equal(scanned.value.kind, 'VCARD');
  const imported = contactFromVCard(scanned.value.contact);
  assert.equal(imported.subtitle, 'Designer');
  assert.equal(imported.primaryUrl, 'https://example.com/portfolio');
  assert.deepEqual(imported.socials, [{ platform: 'github', value: 'kyvlo' }]);
  assert.deepEqual(imported.vcardDetails.phones, ['+198765432']);
  assert.equal(imported.vcardDetails.name.family, '李');
  assert.equal(imported.rawPayload, undefined);
  const draft = contactDraft(imported);
  const checked = validateContact({ ...draft, email: '', note: '', handles: { github: 'kyvlo-dev' } }, imported);
  assert.deepEqual(checked.errors, {});
  assert.equal(checked.input.email, null);
  assert.equal(checked.input.note, null);
  assert.deepEqual(checked.input.vcardDetails.emails, ['two@example.com']);
  assert.ok(validateContact({ ...draft, handles: { github: 'https://github.com.evil.test/x' } }, imported).errors.github);
  assert.ok(validateContact({ ...draft, note: 'x'.repeat(4097) }, imported).errors.note);
  assert.ok(validateContact({ ...draft, note: 'WIFI:T:WPA;S:Test;P:secret;;' }, imported).errors.note);
  assert.equal(contactFromVCard({ ...scanned.value.contact, note: 'WIFI:T:WPA;S:Test;P:secret;;' }).note, null);
  assert.equal(classifyQr(raw.replace('https://example.com/portfolio', 'javascript:alert(1)')).status, 'DANGEROUS');
  assert.notEqual(classifyQr(raw.replace('END:VCARD', 'bad')).status, 'VALID');
  assert.equal(webContactLink('https://example.com@evil.test'), undefined);
  assert.deepEqual(contactSocialActions([{ platform: 'github', value: '@../../evil' }]), []);
  assert.equal(contactSocialActions([{ platform: 'discord', value: 'safe_user' }])[0].destination, undefined);
});

test('native export maps only safe reviewed fields and reports denial, cancel, availability and creation', async () => {
  const contact = {
    fullName: '李 星', subtitle: 'Designer', phone: '+123456789', email: null, primaryUrl: 'javascript:alert(1)',
    note: 'Local context', socials: [{ platform: 'github', value: 'safe-user' }], rawPayload: 'private',
    vcardDetails: { name: { given: '星', family: '李' }, urls: ['https://example.com'] },
  };
  assert.equal(await exportContact(contact), 'unavailable');
  assert.equal(await exportContact(contact, async (native) => {
    assert.equal(native.givenName, '星');
    assert.equal(native.familyName, '李');
    assert.equal(native.jobTitle, 'Designer');
    assert.deepEqual(native.emails, []);
    assert.ok(!Object.hasOwn(native, 'note'));
    assert.ok(!Object.hasOwn(native, 'rawPayload'));
    assert.deepEqual(native.urlAddresses.map(({ url }) => url), ['https://example.com/', 'https://github.com/safe-user']);
    return true;
  }), 'created');
  assert.equal(await exportContact(contact, async () => false), 'canceled');
  assert.equal(await exportContact(contact, async () => { throw { code: 'ERR_PERMISSION_RESTRICTED' }; }), 'denied');
  assert.equal(await exportContact(contact, async () => { throw new Error('No Contacts application'); }), 'unavailable');
});
