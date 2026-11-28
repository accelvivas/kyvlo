const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createRequire } = require('node:module');
const { DatabaseSync } = require('node:sqlite');
const { test } = require('node:test');
const jsQR = require('jsqr');
const ts = require('typescript');
const qrEncoder = createRequire(require.resolve('react-native-qrcode-svg'))('qrcode');

require.extensions['.ts'] = (module, filename) => {
  const source = fs.readFileSync(filename, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  module._compile(outputText, filename);
};

const { createCardsRepository } = require('../src/db/cardsRepo.ts');
const { migrateDatabase } = require('../src/db/client.ts');
const { getCardLinks, getCardQr, makeCardDraft, orderPersonaCards, validateCardDraft } = require('../src/utils/cardIdentity.ts');
const { parseVCard } = require('../src/utils/vcard.ts');
const { openConfirmedScanLink, scanLinkReview } = require('../src/utils/scanSession.ts');
const { validateExternalUrl } = require('../src/utils/urlSecurity.ts');
const { theme } = require('../src/constants/theme.ts');
const { qrModules, qrPixelSize } = require('../src/utils/qrModules.ts');

test('filled QR runs decode with a white quiet zone and use whole physical pixels per module', () => {
  for (const payload of ['https://example.com/profile', 'BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Fixture\r\nN:;Fixture;;;\r\nEND:VCARD']) {
    const quiet = theme.qr.quietZoneModules;
    const { path: filled, extent } = qrModules(payload, quiet);
    const scale = 6;
    const width = extent * scale;
    const rgba = new Uint8ClampedArray(width * width * 4).fill(255);
    for (const [, x, y, count] of filled.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
      assert.ok(+x >= quiet && +y >= quiet && +x + +count <= extent - quiet && +y < extent - quiet);
      for (let row = +y * scale; row < (+y + 1) * scale; row++) {
        for (let col = +x * scale; col < (+x + +count) * scale; col++) rgba.fill(0, (row * width + col) * 4, (row * width + col) * 4 + 3);
      }
    }
    assert.equal(jsQR(rgba, width, width)?.data, payload);
    for (const ratio of [1, 1.5, 2, 2.625, 3]) {
      const size = qrPixelSize(289.5, ratio, extent);
      const pixels = size * ratio / extent;
      assert.ok(Math.abs(pixels - Math.round(pixels)) < 1e-6);
      assert.ok(size <= 289.5);
    }
  }
});
const { personaSwipeDirection, wrapPersona } = require('../src/utils/personaDeck.ts');

test('vertical persona gestures wrap and reject partial or reversing flicks', () => {
  assert.equal(wrapPersona(-1, 3), 2);
  assert.equal(wrapPersona(3, 3), 0);
  assert.equal(personaSwipeDirection(-60, -100), 1);
  assert.equal(personaSwipeDirection(60, 100), -1);
  assert.equal(personaSwipeDirection(19, 600), -1);
  assert.equal(personaSwipeDirection(-19, -600), 1);
  assert.equal(personaSwipeDirection(19, -600), 0);
  assert.equal(personaSwipeDirection(-10, -900), 0);
  let index = 0;
  for (let i = 0; i < 35; i++) index = wrapPersona(index + personaSwipeDirection(-70, -600), 3);
  assert.equal(index, 2);
});

function fixture(file = ':memory:') {
  const sql = new DatabaseSync(file);
  const args = (params) => Array.isArray(params[0]) ? params[0] : params;
  const db = {
    async execAsync(query) { sql.exec(query); },
    async withTransactionAsync(work) {
      sql.exec('BEGIN');
      try { await work(); sql.exec('COMMIT'); } catch (error) { sql.exec('ROLLBACK'); throw error; }
    },
    async runAsync(query, ...params) { return sql.prepare(query).run(...args(params)); },
    async getFirstAsync(query, ...params) { return sql.prepare(query).get(...args(params)) ?? null; },
    async getAllAsync(query, ...params) { return sql.prepare(query).all(...args(params)); },
  };
  return { db, sql, cards: createCardsRepository(db) };
}

function validValue(result) {
  assert.equal(result.status, 'VALID', result.message);
  return result.value;
}

test('current initialized database skips seed writes and still repairs a missing persona', async (t) => {
  const { db, sql, cards } = fixture();
  t.after(() => sql.close());
  await migrateDatabase(db);
  const existing = await cards.getByPersona('professional');
  await cards.update(existing.id, { fullName: 'Keep this identity' });
  let writes = 0;
  let transactions = 0;
  const tracked = { ...db, async runAsync(...args) { writes++; return db.runAsync(...args); },
    async withTransactionAsync(work) { transactions++; return db.withTransactionAsync(work); } };
  await migrateDatabase(tracked);
  assert.deepEqual({ writes, transactions }, { writes: 0, transactions: 0 });
  sql.exec("DELETE FROM my_cards WHERE persona = 'gaming'");
  await migrateDatabase(tracked);
  assert.equal(transactions, 1);
  assert.deepEqual((await cards.getAll()).map((card) => card.persona), ['professional', 'social', 'gaming']);
  assert.equal((await cards.getByPersona('professional')).fullName, 'Keep this identity');
});

function decodeMatrix(payload) {
  // Use the same qrcode encoder resolved by the renderer and decode its pixels independently.
  const { modules } = qrEncoder.create(payload, { errorCorrectionLevel: 'M' });
  const modulesOfWhite = Math.ceil(modules.size * theme.qr.quietZoneModules / 21);
  const pixelsPerModule = 5;
  const width = (modules.size + modulesOfWhite * 2) * pixelsPerModule;
  const pixels = new Uint8ClampedArray(width * width * 4).fill(255);
  for (let y = 0; y < modules.size; y++) {
    for (let x = 0; x < modules.size; x++) {
      if (!modules.data[y * modules.size + x]) continue;
      for (let py = 0; py < pixelsPerModule; py++) {
        for (let px = 0; px < pixelsPerModule; px++) {
          const offset = (((y + modulesOfWhite) * pixelsPerModule + py) * width +
            (x + modulesOfWhite) * pixelsPerModule + px) * 4;
          pixels.fill(0, offset, offset + 3);
        }
      }
    }
  }
  return jsQR(pixels, width, width, { inversionAttempts: 'dontInvert' })?.data;
}

test('all three personas keep independent data, modes, links and accents after SQLite reopen', async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'kyvlo-cards-'));
  const file = path.join(folder, 'cards.db');
  let store = fixture(file);
  try {
    await migrateDatabase(store.db);
    const identities = [
      ['professional', { name: 'Renée 🤝', subtitle: 'A role headline longer than sixty characters can still be saved safely.', portfolio: 'https://example.com/portfolio' }, 'portfolio'],
      ['social', { name: 'Yuki', messenger: '@yuki.example' }, 'messenger'],
      ['gaming', { name: '月影 🎮', discord: 'moon', discordId: '123456789012345678', steam: 'moon_steam' }, 'steam'],
    ];
    for (const [persona, draft, primary] of identities) {
      const card = await store.cards.getByPersona(persona);
      const { errors, update } = validateCardDraft(card, draft);
      assert.deepEqual(errors, {});
      await store.cards.update(card.id, { ...update, defaultMode: 'primary_link', primaryLinkPlatform: primary });
    }
    const saved = await store.cards.getAll();
    store.sql.close();
    store = fixture(file);
    await migrateDatabase(store.db);
    const reopened = await store.cards.getAll();
    assert.equal(reopened.length, 3);
    assert.deepEqual(reopened, saved);
    assert.deepEqual(orderPersonaCards([...reopened].reverse()).map(({ persona }) => persona), ['professional', 'social', 'gaming']);
    assert.deepEqual(reopened.map(({ primaryLinkPlatform }) => primaryLinkPlatform), ['portfolio', 'messenger', 'steam']);
    assert.equal(makeCardDraft(reopened[2]).discordId, '123456789012345678');
    assert.equal(makeCardDraft(reopened[1]).messenger, 'yuki.example');
    assert.equal(makeCardDraft(reopened[0]).portfolio, 'https://example.com/portfolio');
    assert.equal(reopened[1].websiteUrl, null);
  } finally {
    if (store.sql.isOpen) store.sql.close();
    fs.rmSync(folder, { recursive: true, force: true });
  }
});

test('v2 migration preserves a legacy primary link and allows explicit clearing', async (t) => {
  const { db, sql, cards } = fixture();
  t.after(() => sql.close());
  await migrateDatabase(db);
  sql.exec("DROP INDEX idx_vault_public_fingerprint; ALTER TABLE vault_qrs DROP COLUMN public_fingerprint; ALTER TABLE my_cards DROP COLUMN primary_link_key; ALTER TABLE saved_contacts DROP COLUMN relationship_tag; ALTER TABLE saved_contacts DROP COLUMN vcard_details_json; ALTER TABLE saved_contacts DROP COLUMN search_key; ALTER TABLE vault_qrs DROP COLUMN payment_brand; PRAGMA user_version = 2; UPDATE my_cards SET primary_link_platform = 'github' WHERE persona = 'professional'");
  await migrateDatabase(db);
  const card = await cards.getByPersona('professional');
  assert.equal(card.primaryLinkPlatform, 'github');
  assert.equal((await cards.update(card.id, { primaryLinkPlatform: null })).primaryLinkPlatform, null);
  await assert.rejects(cards.update(card.id, { primaryLinkPlatform: 'invented' }), { code: 'invalid_input' });
  assert.equal((await cards.getAll()).length, 3);
});

test('validation reports field errors and omits empty or unlinked optional handles', async (t) => {
  const { db, sql, cards } = fixture();
  t.after(() => sql.close());
  await migrateDatabase(db);
  const professional = await cards.getByPersona('professional');
  const result = validateCardDraft(professional, {
    name: ' ', subtitle: 'x'.repeat(121), phone: '%2B15551234567', email: 'not-an-email',
    portfolio: 'https://alice@example.com', github: 'github.example/unsafe',
  });
  assert.deepEqual(Object.keys(result.errors).sort(), ['email', 'github', 'name', 'phone', 'portfolio', 'subtitle']);
  const gaming = await cards.getByPersona('gaming');
  assert.equal(validateCardDraft(gaming, { name: '月影', discord: 'moon', discordId: '123' }).errors.discordId !== undefined, true);
  const draft = validateCardDraft(gaming, { name: '月影', discord: 'moon' });
  assert.deepEqual(draft.errors, {});
  assert.deepEqual(draft.update.socials, [{ platform: 'discord', value: 'moon' }]);
  assert.deepEqual(getCardLinks({ ...gaming, ...draft.update }), []);
  const clear = validateCardDraft({ ...professional, primaryLinkPlatform: 'portfolio', websiteUrl: 'https://example.com' }, { name: 'Renée' });
  assert.equal(clear.update.primaryLinkPlatform, null);
});

test('vCard and direct link QR matrices decode to the committed values', async (t) => {
  const { db, sql, cards } = fixture();
  t.after(() => sql.close());
  await migrateDatabase(db);
  let card = await cards.getByPersona('professional');
  assert.equal(getCardQr(card).status, 'EMPTY');
  card = await cards.update(card.id, {
    fullName: 'Renée 月影 🎮', websiteUrl: 'https://example.com/about', subtitle: 'Designer',
    socials: [{ platform: 'github', value: 'renee' }],
  });
  const vcard = validValue(getCardQr(card));
  assert.equal(decodeMatrix(vcard), vcard);
  const scanned = validValue(parseVCard(vcard));
  assert.equal(scanned.fullName, card.fullName);
  assert.deepEqual(scanned.urls, ['https://example.com/about', 'https://github.com/renee']);
  assert.deepEqual(scanned.phones, []);
  assert.deepEqual(scanned.emails, []);
  card = await cards.update(card.id, { defaultMode: 'primary_link' });
  assert.equal(getCardQr(card).status, 'EMPTY');
  card = await cards.update(card.id, { primaryLinkPlatform: 'github' });
  const direct = validValue(getCardQr(card));
  assert.equal(direct, 'https://github.com/renee');
  assert.equal(decodeMatrix(direct), direct);
  const destination = validValue(validateExternalUrl(direct));
  assert.equal(scanLinkReview(destination).address, direct);
  const opened = [];
  const open = async (href) => { opened.push(href); };
  assert.equal(await openConfirmedScanLink(destination, false, () => true, open), 'blocked');
  assert.equal(await openConfirmedScanLink(destination, true, () => false, open), 'blocked');
  assert.equal(await openConfirmedScanLink(destination, true, () => true, open), 'opened');
  assert.deepEqual(opened, [direct]);
  assert.equal(getCardQr({ ...card, primaryLinkPlatform: 'portfolio',
    websiteUrl: 'https://example.com/' + 'a'.repeat(1050) }).status, 'OVER_LIMIT');
});
