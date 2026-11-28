const assert = require('node:assert/strict');
const fs = require('node:fs');
const { test } = require('node:test');
const ts = require('typescript');

require.extensions['.ts'] = (module, filename) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  module._compile(outputText, filename);
};

const { createScanSession, canMountScanner, scanDisplayText, scanLinkReview, openConfirmedScanLink } = require('../src/utils/scanSession.ts');
const { classifyQr } = require('../src/utils/qrClassifier.ts');
const { describeScanDestination, qrProfilePlatform } = require('../src/utils/scanDestination.ts');
const { scannedQrPayload } = require('../src/utils/scannedQrPayload.ts');
const { decodedGalleryQr } = require('../src/utils/vaultDraft.ts');

test('first QR holds the scan latch until Scan Again, including across stale camera callbacks', () => {
  const gate = createScanSession();
  const initial = gate.current().ticket;
  assert.equal(gate.capture(initial, false), null);
  const review = gate.capture(initial, true);
  assert.equal(review.phase, 'review');
  for (let i = 0; i < 20; i++) assert.equal(gate.capture(initial, true), null);
  assert.equal(gate.interrupt().phase, 'paused');
  assert.equal(gate.isReview(review.ticket), false);
  assert.equal(gate.capture(gate.current().ticket, true), null);
  const resumed = gate.scanAgain();
  assert.equal(gate.capture(initial, true), null);
  assert.equal(gate.capture(resumed.ticket, true).phase, 'review');
});

test('gallery owns its ticket across system activity and a route loss invalidates late results', () => {
  const gate = createScanSession();
  const camera = gate.current();
  const gallery = gate.beginGallery();
  assert.equal(gate.capture(camera.ticket, true), null);
  assert.equal(gate.beginGallery(), null);
  assert.equal(gate.interrupt(true), gallery);
  assert.equal(gate.finishGallery(gallery.ticket, false).phase, 'camera');
  const second = gate.beginGallery();
  gate.interrupt();
  assert.equal(gate.finishGallery(second.ticket, true), null);
  const third = gate.beginGallery();
  assert.equal(gate.finishGallery(third.ticket, false).phase, 'paused');
  const fourth = gate.beginGallery();
  assert.equal(gate.finishGallery(fourth.ticket, true).phase, 'review');
});

test('permission denial, hardware unavailable, background, and review all unmount the live camera', () => {
  const enabled = { foreground: true, granted: true, available: true, phase: 'camera' };
  assert.equal(canMountScanner(enabled), true);
  for (const change of [
    { foreground: false }, { granted: false }, { available: false },
    { phase: 'gallery' }, { phase: 'review' }, { phase: 'paused' },
  ]) assert.equal(canMountScanner({ ...enabled, ...change }), false);
});

test('gallery results distinguish zero, one, and two QR codes', () => {
  assert.equal(decodedGalleryQr([{ type: 'ean13', data: '123' }]).kind, 'none');
  assert.deepEqual(decodedGalleryQr([{ type: 'qr', data: 'hello' }]), { kind: 'one', payload: 'hello' });
  assert.equal(decodedGalleryQr([{ type: 'qr', data: 'one' }, { type: 'qr', data: 'two' }]).kind, 'multiple');
});

test('camera and native gallery prefer the encoded payload to Android display text', () => {
  const raw = 'https://www.instagram.com/kyvlo/?source=qr';
  const event = { type: 'qr', data: 'Instagram QR', raw };
  assert.equal(scannedQrPayload(event), raw);
  assert.equal(scannedQrPayload({ data: raw, raw: '' }), raw);
  assert.deepEqual(decodedGalleryQr([event]), { kind: 'one', payload: raw });
  assert.equal(classifyQr(scannedQrPayload(event)).value.destination.href, raw);
});

test('labels supported HTTPS destinations by hostname and leaves their targets unchanged', () => {
  for (const [host, title] of [
    ['facebook.com/kyvlo', 'Facebook'], ['m.me/kyvlo', 'Messenger'], ['instagram.com/kyvlo', 'Instagram'],
    ['tiktok.com/@kyvlo', 'TikTok'], ['linkedin.com/in/kyvlo', 'LinkedIn'], ['github.com/kyvlo', 'GitHub'],
    ['steamcommunity.com/id/kyvlo', 'Steam'], ['discord.com/users/123456789012345678', 'Discord'],
  ]) {
    const href = 'https://' + host + '?source=qr';
    const { destination } = classifyQr(href).value;
    assert.equal(destination.href, href);
    assert.deepEqual(describeScanDestination(destination), { kind: 'social', title: title + ' link detected' });
  }
  const payment = classifyQr('https://paypal.me/kyvlo/12').value.destination;
  assert.equal(describeScanDestination(payment).kind, 'payment');
  assert.equal(describeScanDestination(classifyQr('https://instagram.com.example.test/kyvlo').value.destination).kind, 'website');
  assert.equal(describeScanDestination(classifyQr('http://m.me/kyvlo').value.destination).kind, 'website');
});

test('recognizes checksummed structured payment data without supplying a launch destination', () => {
  const fixture = '00020101021126080004TEST53036085802PH63049F12';
  assert.deepEqual(classifyQr(fixture).value, { kind: 'PAYMENT', payload: fixture });
  assert.equal(classifyQr(fixture.replace('9F12', '0000')).status, 'UNSUPPORTED');
  assert.equal(classifyQr('000201junk63040000').status, 'UNSUPPORTED');
  assert.equal(classifyQr('upi://pay').status, 'UNSUPPORTED');
});

test('branding uses validated HTTPS platform identifiers and leaves ambiguous QR content generic', () => {
  assert.equal(qrProfilePlatform('https://www.instagram.com/kyvlo'), 'instagram');
  assert.equal(qrProfilePlatform('https://discord.com/users/123456789012345678'), 'discord');
  assert.equal(qrProfilePlatform('https://m.me/kyvlo'), 'messenger');
  for (const value of ['https://instagram.com.example.test/kyvlo', 'https://instagram.com:8443/kyvlo',
    'https://instagram.com@other.test/kyvlo', 'https://discord.com/redirect', 'http://m.me/kyvlo',
    'GCash', 'Maya', 'GoTyme', '00020101021126080004TEST53036085802PH63049F12']) {
    assert.equal(qrProfilePlatform(value), undefined, value);
  }
});

test('brand registry bundles valid local images and honors surface-specific usage', () => {
  const images = [];
  require.extensions['.png'] = (module, filename) => { module.exports = images.push(filename); };
  require.extensions['.jpg'] = require.extensions['.png'];
  let getBrandAsset;
  try { ({ getBrandAsset } = require('../src/constants/brandAssets.ts')); }
  finally { delete require.extensions['.png']; delete require.extensions['.jpg']; }

  for (const brand of ['facebook', 'messenger', 'instagram', 'linkedin', 'discord']) {
    const { source } = getBrandAsset(brand, 'profile');
    const png = fs.readFileSync(images[source - 1]);
    assert.match(images[source - 1], new RegExp(brand + '\\.png$'));
    assert.equal(png.toString('ascii', 1, 4), 'PNG');
    assert.equal(Math.max(png.readUInt32BE(16), png.readUInt32BE(20)), 240);
  }
  assert.ok(getBrandAsset('instagram', 'destination'));
  assert.ok(getBrandAsset('discord', 'editor'));
  assert.equal(getBrandAsset('linkedin', 'editor'), undefined);
  assert.equal(getBrandAsset('messenger', 'destination'), undefined);
  for (const [brand, file] of [['github', 'GIthub.png'], ['tiktok', 'Tiktok.png'], ['steam', 'Steam.png']]) {
    assert.ok(images[getBrandAsset(brand, 'profile').source - 1].endsWith(file));
  }
  for (const [brand, file] of [['gcash', 'GCash.jpg'], ['gotyme', 'GoTyme.jpg'], ['maribank', 'Maribank.png']]) {
    assert.ok(images[getBrandAsset(brand, 'payment').source - 1].endsWith(file));
    assert.equal(getBrandAsset(brand, 'destination'), undefined);
  }
  for (const unknown of ['gcash', 'maya', 'gotyme', '__proto__', 'constructor', '']) {
    assert.equal(getBrandAsset(unknown, 'profile'), undefined);
  }
});

test('all four formats classify and invalid protocols stay inert', () => {
  for (const [payload, kind] of [
    ['BEGIN:VCARD\r\nVERSION:3.0\r\nFN:Test\r\nN:;Test;;;\r\nEND:VCARD\r\n', 'VCARD'],
    ['WIFI:T:WPA;S:Sample;P:fixture;;', 'WIFI'],
    ['HTTPS://example.com/guide', 'URL'],
    ['A multiline note\nwith Unicode 🌿', 'TEXT'],
  ]) assert.equal(classifyQr(payload).value.kind, kind);
  assert.equal(classifyQr('BEGIN:VCARD\nFN:Broken').status, 'MALFORMED');
  assert.equal(classifyQr('WIFI:T:WPA;S:NoPassword;;').status, 'MALFORMED');
  assert.equal(classifyQr('JaVaScRiPt:%0aalert(1)').status, 'DANGEROUS');
  assert.equal(classifyQr('some-app://unfamiliar').status, 'UNSUPPORTED');
  assert.equal(classifyQr('  ').status, 'EMPTY');
  assert.equal(classifyQr('x'.repeat(8193)).status, 'OVER_LIMIT');
  assert.equal(scanDisplayText('One\nTwo\u202e🌿'), 'One\nTwo🌿');
});

test('scan review hides private link parameters and keeps the full URL only for confirmed opening', async () => {
  const href = 'https://example.test/account?token=fixture#fragment';
  const { destination } = classifyQr(href).value;
  assert.deepEqual(scanLinkReview(destination), {
    address: 'https://example.test/account', hasHiddenParameters: true, clipboardAllowed: false,
  });
  assert.equal(scanLinkReview(classifyQr('https://example.test/public').value.destination).clipboardAllowed, true);
  for (const uri of ['tel:+123456789', 'mailto:fixture@example.test', 'https://paypal.me/fixture']) {
    assert.equal(scanLinkReview(classifyQr(uri).value.destination).clipboardAllowed, false);
  }
  const opened = [];
  assert.equal(await openConfirmedScanLink(destination, true, () => true, async (value) => { opened.push(value); }), 'opened');
  assert.deepEqual(opened, [href]);
});

test('an opener runs only for a current, unchanged and explicitly confirmed destination', async () => {
  const calls = [];
  const open = async (href) => { calls.push(href); };
  for (const raw of ['HTTPS://Bücher.DE:8443/path', 'http://example.com', 'mailto:team@example.com', 'tel:+15551234567']) {
    const { destination } = classifyQr(raw).value;
    assert.equal(await openConfirmedScanLink(destination, false, () => true, open), 'blocked');
    assert.equal(await openConfirmedScanLink(destination, true, () => false, open), 'blocked');
    assert.equal(await openConfirmedScanLink({ ...destination, preview: 'different.example' }, true, () => true, open), 'blocked');
    for (const unsafe of ['file:///tmp/x', 'javascript:alert(1)', 'data:text/html,x', 'intent://x', 'https://u@example.com']) {
      assert.equal(await openConfirmedScanLink({ ...destination, href: unsafe }, true, () => true, open), 'blocked');
    }
    assert.equal(await openConfirmedScanLink(destination, true, () => true, open), 'opened');
  }
  assert.deepEqual(calls, [
    'https://xn--bcher-kva.de:8443/path', 'http://example.com/', 'mailto:team@example.com', 'tel:+15551234567',
  ]);
  assert.equal(await openConfirmedScanLink(classifyQr('https://example.com').value.destination, true, () => true,
    async () => { throw new Error('No handler'); }), 'failed');
});
