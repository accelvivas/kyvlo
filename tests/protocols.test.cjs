const assert = require('node:assert/strict');
const { Buffer } = require('node:buffer');
const fs = require('node:fs');
const { test } = require('node:test');
const ts = require('typescript');

require.extensions['.ts'] = (module, filename) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  module._compile(outputText, filename);
};

const { serializeVCard, parseVCard, VCARD_EXPORT_BYTE_LIMIT } = require('../src/utils/vcard.ts');
const { serializeWifiQr, parseWifiQr, isPasswordWifi } = require('../src/utils/wifiQr.ts');
const { validateExternalUrl } = require('../src/utils/urlSecurity.ts');
const { classifyQr } = require('../src/utils/qrClassifier.ts');
const { routeId } = require('../src/utils/routeId.ts');
const { normalizeSocial } = require('../src/constants/socials.ts');

function value(result) {
  assert.equal(result.status, 'VALID', result.message);
  return result.value;
}

test('dynamic route IDs accept local record keys and reject missing, repeated or malformed parameters', () => {
  for (const id of ['card-professional', 'vault-a_1', 'contact:local.1']) assert.equal(routeId(id), id);
  for (const id of [undefined, null, '', '.', '..', 12, ['card-social'], 'card/social', 'card%2Fsocial', 'card social', 'a'.repeat(129)]) {
    assert.equal(routeId(id), null);
  }
});

test('vCard 3.0 escapes Unicode text and injection, unfolds at 75 UTF-8 octets and preserves contact fields', () => {
  const given = 'Ána 😀';
  const family = 'O’Reilly, Jr.; \\';
  const note = 'Reminder\r\nTEL:+15551234567\n' + '🧭é'.repeat(52);
  const payload = value(serializeVCard({
    fullName: given + ' ' + family + '\nEMAIL:fake@example.com',
    name: { given, family },
    phones: ['+1 (555) 123-4567'],
    emails: ['ana@example.com', ' '],
    urls: ['https://example.com/a,b;c?search=%20'],
    note,
  }));
  assert.ok(payload.startsWith('BEGIN:VCARD\r\nVERSION:3.0\r\n'));
  assert.ok(payload.endsWith('END:VCARD\r\n'));
  assert.match(payload, /\r\n /);
  assert.ok(payload.split('\r\n').every((line) => Buffer.byteLength(line, 'utf8') <= 75));
  assert.equal(payload.match(/^TEL:/gm).length, 1);
  assert.equal(payload.match(/^EMAIL:/gm).length, 1);
  const decoded = value(parseVCard(payload));
  assert.deepEqual(decoded.name, { given, family, additional: '', prefix: '', suffix: '' });
  assert.deepEqual(decoded.phones, ['+1 (555) 123-4567']);
  assert.deepEqual(decoded.emails, ['ana@example.com']);
  assert.deepEqual(decoded.urls, ['https://example.com/a,b;c?search=%20']);
  assert.equal(decoded.note, note.replace('\r\n', '\n'));
  assert.ok(decoded.fullName.endsWith('\nEMAIL:fake@example.com'));
});

test('vCard rejects malformed, unsupported, dangerous, empty and dense records without echoing fields', () => {
  const shell = (body) => ['BEGIN:VCARD', 'VERSION:3.0', 'FN:Name', 'N:;Name;;;', body, 'END:VCARD'].join('\r\n');
  for (const [input, status] of [
    [' ', 'EMPTY'],
    [shell('URL:javascript:alert(1)'), 'DANGEROUS'],
    [shell('FN:Injected'), 'MALFORMED'],
    [shell('NOTE:broken\\q'), 'MALFORMED'],
    [shell('NOTE:example').replace('3.0', '4.0'), 'UNSUPPORTED'],
    [shell('NOTE:example').replace('N:;Name;;;\r\n', ''), 'MALFORMED'],
    [shell('NOTE:example').replace('\r\nFN:', '\rFN:'), 'MALFORMED'],
    [shell('NOTE:\u0000'), 'MALFORMED'],
    [shell('NOTE:x').repeat(2000), 'OVER_LIMIT'],
  ]) {
    assert.equal(parseVCard(input).status, status);
  }
  const card = { fullName: 'Name', name: {} };
  assert.equal(serializeVCard({ ...card, note: '\ud800' }).status, 'MALFORMED');
  assert.equal(serializeVCard({ ...card, emails: ['one@example.com\r\nTEL:123'] }).status, 'MALFORMED');
  const nearLimit = value(serializeVCard({ ...card, note: 'é'.repeat(440) }));
  assert.ok(Buffer.byteLength(nearLimit, 'utf8') <= VCARD_EXPORT_BYTE_LIMIT);
  assert.equal(serializeVCard({ ...card, note: '😀'.repeat(300) }).status, 'OVER_LIMIT');
});

test('Wi-Fi modes round-trip delimiters, backslashes, quotes, Unicode, and hidden status', () => {
  for (const security of ['WPA', 'WPA2', 'WEP', 'nopass']) {
    const password = security === 'nopass' ? undefined : ' päss\\word:;, "🔒" ';
    const input = { ssid: 'Cafe;Guest,é:\\ "☕"', security, password, hidden: true };
    const payload = value(serializeWifiQr(input));
    const network = value(parseWifiQr(payload));
    assert.equal(network.ssid, input.ssid);
    assert.equal(network.password, password);
    assert.equal(network.security, security);
    assert.equal(network.hidden, true);
    assert.equal(network.sensitive, Boolean(password));
    assert.equal(isPasswordWifi(payload), Boolean(password));
    if (!password) assert.ok(!payload.includes(';P:'));
  }
});

test('malformed Wi-Fi stays inert and password detection remains conservative', () => {
  for (const [payload, status] of [
    ['WIFI:T:WPA;S:Name;P:secret;', 'MALFORMED'],
    ['WIFI:T:WPA;S:Name\\q;P:secret;;', 'MALFORMED'],
    ['WIFI:T:WPA;S:Name;S:Another;P:secret;;', 'MALFORMED'],
    ['WIFI:T:WPA;S:Name;H:maybe;P:secret;;', 'MALFORMED'],
    ['WIFI:T:WPA;S:Name;;', 'MALFORMED'],
    ['WIFI:T:nopass;S:Name;P:secret;;', 'DANGEROUS'],
    ['WIFI:T:WPA2-EAP;S:Name;P:secret;;', 'UNSUPPORTED'],
    ['WIFI:S:Wi\u0000Fi;;', 'MALFORMED'],
    ['WIFI:S:' + 'x'.repeat(8192) + ';;', 'OVER_LIMIT'],
  ]) {
    assert.equal(parseWifiQr(payload).status, status);
  }
  assert.ok(isPasswordWifi('WIFI :T:WPA;S:Name;P:secret'));
  assert.ok(!isPasswordWifi('WIFI:S:Name\\;P:part-of-name;;'));
  assert.equal(serializeWifiQr({ ssid: 'abc', security: 'WPA' }).status, 'MALFORMED');
  assert.equal(serializeWifiQr({ ssid: 'abc', security: 'nopass', password: 'x' }).status, 'DANGEROUS');
  assert.equal(serializeWifiQr({ ssid: '😀'.repeat(140), security: 'nopass' }).status, 'OVER_LIMIT');
});

test('all eight social presets build fixed destinations and reject URLs, paths and duplicate @', () => {
  const mappings = {
    linkedin: 'https://linkedin.com/in/alex',
    github: 'https://github.com/alex',
    facebook: 'https://facebook.com/alex',
    messenger: 'https://m.me/alex',
    instagram: 'https://instagram.com/alex',
    tiktok: 'https://tiktok.com/@alex',
    discord: 'https://discord.com/users/123456789012345678',
    steam: 'https://steamcommunity.com/id/alex',
  };
  for (const [platform, url] of Object.entries(mappings)) {
    const normalized = value(normalizeSocial({ platform, handle: ' @alex ', numericUserId: '123456789012345678' }));
    assert.equal(normalized.handle, 'alex');
    assert.equal(normalized.url, url);
    for (const handle of ['@@alex', 'https://example.com/alex', 'evil.example/alex', '%2Falex', 'alex\n', '..']) {
      assert.equal(normalizeSocial({ platform, handle }).status, 'MALFORMED');
    }
  }
  assert.equal(value(normalizeSocial({ platform: 'discord', handle: 'alex' })).url, undefined);
  for (const numericUserId of ['-123', '123', '123456789012345678/x', '18446744073709551616']) {
    assert.equal(normalizeSocial({ platform: 'discord', handle: 'alex', numericUserId }).status, 'MALFORMED');
  }
});

test('URL previews canonicalize safe destinations without trusting Unicode host display', () => {
  const idn = value(validateExternalUrl('HTTPS://Bücher.DE:8443/path/a%20b?x=%25'));
  assert.equal(idn.href, 'https://xn--bcher-kva.de:8443/path/a%20b?x=%25');
  assert.equal(idn.hostname, 'xn--bcher-kva.de');
  assert.equal(idn.preview, 'xn--bcher-kva.de:8443');
  assert.equal(idn.idn, true);
  assert.equal(value(validateExternalUrl('https://xn--bcher-kva.de')).idn, true);
  assert.equal(value(validateExternalUrl('http://example.com')).risk, 'unencrypted');
  assert.equal(value(validateExternalUrl('https://[2001:db8::1]:8443')).preview, '[2001:db8::1]:8443');
  assert.equal(value(validateExternalUrl('MAILTO:Alex%40EXAMPLE.com')).preview, 'Alex@example.com');
  assert.equal(value(validateExternalUrl('TEL:%2B1-555-123-4567')).href, 'tel:+15551234567');
});

test('URL allowlist denies blocked, obfuscated, ambiguous and malformed inputs', () => {
  for (const [input, status] of [
    ['JaVaScRiPt:%0aalert(1)', 'DANGEROUS'],
    ['java\u0009script:alert(1)', 'DANGEROUS'],
    ['%6aavascript%3aalert(1)', 'DANGEROUS'],
    ['https%3A%2F%2Fexample.com', 'DANGEROUS'],
    ['data:text/html,example', 'DANGEROUS'],
    ['file:///tmp/report', 'DANGEROUS'],
    ['intent://example', 'DANGEROUS'],
    ['https://user@example.com', 'DANGEROUS'],
    ['https://user%40example.com', 'DANGEROUS'],
    ['https://example.com/%250D%250A', 'DANGEROUS'],
    ['https://example.com/%E2%80%AE', 'DANGEROUS'],
    ['https://example.com\\@elsewhere.example', 'DANGEROUS'],
    ['https://127.1', 'DANGEROUS'],
    ['https://example.com/%zz', 'MALFORMED'],
    ['https://example.com/%FF', 'MALFORMED'],
    ['https:example.com', 'MALFORMED'],
    ['https:///example.com', 'MALFORMED'],
    ['https://example.com:65536', 'MALFORMED'],
    ['https://exa_mple.com', 'MALFORMED'],
    ['mailto:alex@example.com?bcc=other@example.com', 'MALFORMED'],
    ['tel:*123%23', 'MALFORMED'],
    ['ftp://example.com', 'UNSUPPORTED'],
    ['https://example.com/' + 'x'.repeat(2048), 'OVER_LIMIT'],
  ]) {
    assert.equal(validateExternalUrl(input).status, status, input);
  }
});

test('classifier preserves protocol priority, typed denials, and mandatory confirmation', () => {
  const card = value(serializeVCard({ fullName: 'Name', name: {}, urls: ['https://example.com'] }));
  const wifi = value(serializeWifiQr({ ssid: 'Example', security: 'nopass' }));
  assert.equal(value(classifyQr(card)).kind, 'VCARD');
  assert.equal(value(classifyQr(wifi)).kind, 'WIFI');
  assert.equal(value(classifyQr('HTTPS://example.com')).requiresConfirmation, true);
  assert.equal(value(classifyQr('Meeting notes: offline 🚲')).kind, 'TEXT');
  assert.equal(classifyQr('WIFI:garbled').status, 'MALFORMED');
  assert.equal(classifyQr('BEGIN:VCARD\nFN:Example').status, 'MALFORMED');
  assert.equal(classifyQr('%6aavascript%3Aalert(1)').status, 'DANGEROUS');
  assert.equal(classifyQr('java\u202escript:alert(1)').status, 'DANGEROUS');
  assert.equal(classifyQr('java script:alert(1)').status, 'DANGEROUS');
  assert.equal(classifyQr(' \r\n').status, 'EMPTY');
  assert.equal(classifyQr('😀'.repeat(2049)).status, 'OVER_LIMIT');
});
