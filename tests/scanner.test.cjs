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

const { createScanSession, canMountScanner, scanDisplayText, openConfirmedScanLink } = require('../src/utils/scanSession.ts');
const { classifyQr } = require('../src/utils/qrClassifier.ts');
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
