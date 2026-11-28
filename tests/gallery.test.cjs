const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createRequire } = require('node:module');
const { test } = require('node:test');
const ts = require('typescript');
const png = require('upng-js');
const qr = createRequire(require.resolve('react-native-qrcode-svg'))('qrcode');

require.extensions['.ts'] = (module, filename) => {
  const source = fs.readFileSync(filename, 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  });
  module._compile(outputText, filename);
};

const { decodeGalleryImage, focusedRegions, fullRegion, pixelCrop, scanGalleryPng, selectedGalleryAsset } = require('../src/utils/galleryDecode.ts');
const { canAttemptVaultDraft, prepareVaultDraft } = require('../src/utils/vaultDraft.ts');
const { classifyQr } = require('../src/utils/qrClassifier.ts');
const { needsVaultProtection, suggestedVaultCategory } = require('../src/utils/vaultPolicy.ts');
const { VaultError } = require('../src/db/vaultSecrets.ts');

function canvas(width, height) {
  return { width, height, pixels: new Uint8Array(width * height * 4).fill(255) };
}

function fill(image, x, y, width, height, rgba) {
  for (let row = y; row < y + height; row++) {
    for (let col = x; col < x + width; col++) image.pixels.set(rgba, (row * image.width + col) * 4);
  }
}

const ink = [0, 0, 0, 255];
const white = [255, 255, 255, 255];

function symbol(image, payload, x, y, scale = 4) {
  const { modules } = qr.create(payload, { errorCorrectionLevel: 'H' });
  const edge = (modules.size + 8) * scale;
  fill(image, x, y, edge, edge, white);
  for (let row = 0; row < modules.size; row++) {
    for (let col = 0; col < modules.size; col++) {
      if (modules.get(row, col)) fill(image, x + (col + 4) * scale, y + (row + 4) * scale, scale, scale, ink);
    }
  }
}

function pngBytes(image) {
  return new Uint8Array(png.encode([image.pixels.buffer], image.width, image.height, 0));
}

function cropped(image, region) {
  const crop = pixelCrop(region, image);
  const result = canvas(crop.width, crop.height);
  for (let y = 0; y < crop.height; y++) {
    const start = ((crop.originY + y) * image.width + crop.originX) * 4;
    result.pixels.set(image.pixels.subarray(start, start + crop.width * 4), y * crop.width * 4);
  }
  return result;
}

function rotate(image) {
  const result = canvas(image.height, image.width);
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      const start = (y * image.width + x) * 4;
      result.pixels.set(image.pixels.subarray(start, start + 4), (x * result.width + image.height - y - 1) * 4);
    }
  }
  return result;
}

const samples = [
  ['standard black and white', 'https://example.test/loyalty', null],
  ['GCash-style with a blue header', '0002011GCASH-TEST-ONLY', [21, 94, 239, 255]],
  ['Maya-style with a green header', '0002012MAYA-TEST-ONLY', [50, 179, 113, 255]],
  ['bank transfer with surrounding receipt lines', '0002013BANK-TEST-ONLY', [22, 42, 71, 255]],
  ['protected Wi-Fi', 'WIFI:T:WPA;S:FixtureOnly;P:fictional-test-value;;', null],
];

function screenshot(payload, color) {
  const image = canvas(400, 650);
  if (color) {
    fill(image, 0, 0, 400, 96, color);
    fill(image, 25, 39, 140, 12, white);
    [110, 63, 143, 190].forEach((width, i) => fill(image, 25, 460 + i * 24, width, 7, [48, 58, 73, 255]));
  }
  symbol(image, payload, 99, 200);
  return image;
}

for (const [label, payload, color] of samples) {
  test('decodes a local PNG screenshot for ' + label, () => {
    assert.deepEqual(scanGalleryPng(pngBytes(screenshot(payload, color))), { kind: 'one', payload });
  });
}

test('decodes a small QR, rotated long image, and a manual crop with the full quiet zone', () => {
  const payload = 'TINY-LOCAL-QR';
  const image = canvas(390, 1290);
  symbol(image, payload, 170, 630, 2);
  assert.deepEqual(scanGalleryPng(pngBytes(image)), { kind: 'one', payload });
  assert.deepEqual(scanGalleryPng(pngBytes(rotate(image))), { kind: 'one', payload });
  const area = { x: 0.39, y: 0.47, width: 0.25, height: 0.1 };
  assert.deepEqual(scanGalleryPng(pngBytes(cropped(image, area))), { kind: 'one', payload });
  for (const region of focusedRegions(image)) {
    const rect = pixelCrop(region, image);
    assert.ok(rect.originX + rect.width <= image.width && rect.originY + rect.height <= image.height);
  }
});

test('distinguishes blank, corrupt and multi-code PNGs including repeated identical QR payloads', () => {
  assert.deepEqual(scanGalleryPng(pngBytes(canvas(400, 300))), { kind: 'none' });
  assert.throws(() => scanGalleryPng(Uint8Array.of(137, 80, 78, 71)));
  for (const second of ['SECOND', 'FIRST']) {
    const image = canvas(540, 340);
    symbol(image, 'FIRST', 35, 50, 5);
    symbol(image, second, 315, 50, 5);
    assert.deepEqual(scanGalleryPng(pngBytes(image)), { kind: 'multiple' });
  }
});

function adapter(image, { scanNative, render, prepare } = {}) {
  const calls = [];
  const pending = new Map();
  let index = 0;
  return {
    calls, pending, decoder: {
      async scanNative(uri) {
        calls.push(['native', uri]);
        if (scanNative) return scanNative(uri);
        throw new Error('Simulated Google Play Services/ML Kit failure');
      },
      async prepare() {
        calls.push(['prepare']);
        if (prepare) await prepare();
        return {
          size: image,
          async render(region) {
            const uri = 'temporary-' + ++index;
            calls.push(['render', region]);
            pending.set(uri, render ? await render(region) : pngBytes(cropped(image, region)));
            return uri;
          },
          release() { calls.push(['release']); },
        };
      },
      async readBytes(uri) { return pending.get(uri); },
      remove(uri) { assert.ok(pending.delete(uri)); calls.push(['remove', uri]); },
    },
  };
}

test('uses the actual original URI first and only accepts nonempty native QR results', async () => {
  const payload = 'READABLE';
  const signal = new AbortController().signal;
  const fixture = adapter(screenshot(payload), { scanNative: async () => [{ type: 'qr', data: payload }] });
  assert.deepEqual(await decodeGalleryImage('picked-file', fixture.decoder, signal), { kind: 'one', payload, wholeImage: true });
  assert.deepEqual(fixture.calls, [['native', 'picked-file']]);
  const malformed = adapter(screenshot(payload), { scanNative: async () => [null, { type: 'qr', data: '   ' }] });
  assert.deepEqual(await decodeGalleryImage('picked-file', malformed.decoder, signal), { kind: 'one', payload, wholeImage: true });
  assert.equal(malformed.pending.size, 0);
});

test('recovers from native image or ML Kit exceptions through offline normalized PNG decoding', async () => {
  const payload = samples[1][1];
  const fixture = adapter(screenshot(payload, samples[1][2]));
  const scanned = await decodeGalleryImage('picked-file', fixture.decoder, new AbortController().signal);
  assert.deepEqual(scanned, { kind: 'one', wholeImage: true, payload });
  assert.deepEqual(fixture.calls.map(([stage]) => stage), ['native', 'prepare', 'render', 'native', 'remove', 'release']);
});

test('a gallery QR screenshot reaches the same destination classifier as a live scan', async () => {
  const payload = 'https://m.me/kyvlo?ref=fixture';
  const fixture = adapter(screenshot(payload));
  const result = await decodeGalleryImage('picked-file', fixture.decoder, new AbortController().signal);
  assert.equal(result.kind, 'one');
  assert.deepEqual(classifyQr(result.payload), classifyQr(payload));
  assert.equal(classifyQr(result.payload).value.destination.href, payload);
});

test('tries bounded automatic crops after a full image miss, and retries a user crop separately', async () => {
  const payload = 'A LITTLE LOYALTY QR';
  const image = canvas(500, 1000);
  symbol(image, payload, 165, 470, 3);
  const fixture = adapter(image, {
    render: async (region) => pngBytes(region === fullRegion ? canvas(300, 600) : cropped(image, region)),
  });
  const signal = new AbortController().signal;
  assert.deepEqual(await decodeGalleryImage('picked-file', fixture.decoder, signal), { kind: 'one', wholeImage: false, payload });
  assert.equal(fixture.pending.size, 0);
  const manual = { x: 0.28, y: 0.45, width: 0.3, height: 0.21 };
  const manualFixture = adapter(image);
  assert.deepEqual(await decodeGalleryImage('picked-file', manualFixture.decoder, signal, manual), { kind: 'one', wholeImage: false, payload });
  assert.equal(manualFixture.calls[0][0], 'prepare');
});

test('cancellation skips work or cleans in-flight image files without publishing a QR', async () => {
  assert.equal(selectedGalleryAsset({ canceled: true, assets: null }), null);
  assert.throws(() => selectedGalleryAsset({ canceled: false, assets: [] }), { code: 'image_unavailable' });
  const asset = { uri: 'file:///picker-cache.png', width: 120, height: 300, assetId: 'not-the-uri' };
  assert.equal(selectedGalleryAsset({ canceled: false, assets: [asset] }).uri, asset.uri);
  const fixture = adapter(screenshot('STALE'));
  const canceled = new AbortController();
  canceled.abort();
  assert.deepEqual(await decodeGalleryImage('picked-file', fixture.decoder, canceled.signal), { kind: 'cancelled' });
  assert.deepEqual(fixture.calls, []);
  const background = new AbortController();
  const inFlight = adapter(screenshot('STALE'), {
    scanNative: async (uri) => {
      if (uri.startsWith('temporary-')) background.abort();
      return [];
    },
  });
  assert.deepEqual(await decodeGalleryImage('picked-file', inFlight.decoder, background.signal), { kind: 'cancelled' });
  assert.equal(inFlight.pending.size, 0);
  assert.deepEqual(inFlight.calls.at(-1), ['release']);
});

test('parallel calls isolate their own files and separate format, decoder, storage and size errors', async () => {
  const first = adapter(screenshot('NEW'));
  const second = adapter(screenshot('NEXT'));
  const signal = new AbortController().signal;
  const results = await Promise.all([
    decodeGalleryImage('first-file', first.decoder, signal), decodeGalleryImage('second-file', second.decoder, signal),
  ]);
  assert.deepEqual(results.map((item) => item.payload), ['NEW', 'NEXT']);
  assert.equal(first.pending.size + second.pending.size, 0);
  const image = canvas(180, 220);
  const cases = [
    ['none', adapter(image)],
    ['format', adapter(image, { prepare: async () => { throw new Error('bad image'); } })],
    ['decoder', adapter(image, { render: async () => new Uint8Array() })],
    ['storage', adapter(image, { render: async () => { throw new VaultError('disk_space', 'low disk'); } })],
    ['limit', adapter(image, { prepare: async () => { throw new VaultError('image_too_large', 'limit'); } })],
  ];
  for (const [expected, fixture] of cases) {
    const result = await decodeGalleryImage('picked-file', fixture.decoder, signal);
    assert.equal(result.kind === 'error' ? result.reason : result.kind, expected);
    assert.equal(fixture.pending.size, 0);
  }
});

test('preserves eligible originals only after public confirmation and routes Wi-Fi and payment payloads to protection', () => {
  const draft = (payload, category, mode, publicConfirmed) => prepareVaultDraft({
    title: 'Fixture', category, protected: false, content: {
      kind: 'gallery', choice: { kind: payload ? 'one' : 'none', uri: 'file:///fixture.png', payload }, mode, publicConfirmed,
    },
  });
  assert.equal(draft(undefined, 'loyalty', 'image', false).status, 'DANGEROUS');
  assert.equal(draft(undefined, 'loyalty', 'image', true).status, 'DANGEROUS');
  assert.equal(draft(undefined, 'payment', 'image', true).status, 'DANGEROUS');
  assert.equal(draft('https://example.test/pay', 'payment', 'image', true).status, 'DANGEROUS');
  assert.equal(draft('https://example.test/public', 'other', 'image', true).value.renderType, 'image');
  for (const [, payload] of [samples[1], samples[2], samples[3], samples[4]]) {
    const category = suggestedVaultCategory(payload);
    assert.ok(category === 'wifi' || category === 'payment');
    assert.equal(needsVaultProtection(payload, 'other'), true);
    assert.equal(draft(payload, 'other', 'image', true).status, 'DANGEROUS');
    assert.equal(draft(payload, category, 'vector', false).value.isSensitive, true);
  }
});

test('a decoded gallery QR allows validation even when title or public consent is missing', () => {
  const content = { kind: 'gallery', mode: 'image', publicConfirmed: false,
    choice: { kind: 'one', uri: 'file:///fixture.png', payload: 'https://example.test/public' } };
  const draft = { category: 'other', title: '', protected: false, content };
  assert.equal(canAttemptVaultDraft({ ...content, choice: null }), false);
  assert.equal(canAttemptVaultDraft({ ...content, choice: { kind: 'none' } }), false);
  assert.equal(canAttemptVaultDraft(content), true);
  assert.equal(prepareVaultDraft(draft).field, 'title');
  assert.equal(prepareVaultDraft({ ...draft, title: 'Fixture' }).field, 'image');
  assert.equal(prepareVaultDraft({ ...draft, title: 'Fixture', content: { ...content, publicConfirmed: true } }).status, 'VALID');
});
