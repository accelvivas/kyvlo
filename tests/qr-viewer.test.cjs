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

const { createQRBrightnessLease } = require('../src/utils/qrBrightnessLease.ts');
const { createProtectedQrSession } = require('../src/utils/protectedQrSession.ts');
const { confirmVaultAuthentication, vaultAuthenticationPolicy } = require('../src/utils/vaultAuthentication.ts');
const { VaultError } = require('../src/db/vaultSecrets.ts');

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

const baseline = { kind: 'activity', value: 0.3175 };

test('overlapping viewers read one baseline and restore that exact value once', async () => {
  const operations = [];
  const lease = createQRBrightnessLease({
    foreground: () => true,
    async read() { operations.push('read'); return baseline; },
    async boost() { operations.push('boost'); },
    async restore(previous) { operations.push(previous); },
  });
  const releaseOne = lease.acquire(() => assert.fail('Brightness unexpectedly failed'));
  const releaseTwo = lease.acquire(() => assert.fail('Brightness unexpectedly failed'));
  await lease.idle();
  releaseOne();
  releaseOne();
  await lease.idle();
  assert.deepEqual(operations, ['read', 'boost']);
  releaseTwo();
  await lease.idle();
  assert.deepEqual(operations, ['read', 'boost', baseline]);
});

test('background during a pending read prevents the brightness write', async () => {
  let foreground = true;
  const started = deferred();
  const read = deferred();
  const lease = createQRBrightnessLease({
    foreground: () => foreground,
    read() { started.resolve(); return read.promise; },
    async boost() { assert.fail('No QR is visible'); },
    async restore() { assert.fail('There was no override'); },
  });
  const release = lease.acquire(() => {});
  await started.promise;
  foreground = false;
  release();
  read.resolve(baseline);
  await lease.idle();
});

test('late boost finishes before the old baseline restores and a reopened viewer reads again', async () => {
  const started = deferred();
  const boost = deferred();
  const restoring = deferred();
  const canRestore = deferred();
  const calls = [];
  const lease = createQRBrightnessLease({
    foreground: () => true,
    async read() { calls.push('read'); return baseline; },
    async boost() { calls.push('boost'); started.resolve(); await boost.promise; },
    async restore(previous) { calls.push(previous); restoring.resolve(); await canRestore.promise; },
  });
  const release = lease.acquire(() => {});
  await started.promise;
  release();
  boost.resolve();
  await restoring.promise;
  const reopen = lease.acquire(() => {});
  assert.deepEqual(calls, ['read', 'boost', baseline]);
  canRestore.resolve();
  await lease.idle();
  assert.deepEqual(calls, ['read', 'boost', baseline, 'read', 'boost']);
  reopen();
  await lease.idle();
  assert.deepEqual(calls, ['read', 'boost', baseline, 'read', 'boost', baseline]);
});

test('a rejected write keeps the inherited baseline for restore retry and unavailable data causes no write', async () => {
  const restores = [];
  const inherited = { kind: 'inherited' };
  let failed = 0;
  const lease = createQRBrightnessLease({
    foreground: () => true,
    async read() { return inherited; },
    async boost() { throw new Error('Rejected'); },
    async restore(previous) {
      restores.push(previous);
      if (restores.length === 1) throw new Error('No activity');
    },
  });
  const release = lease.acquire(() => { failed++; });
  await lease.idle();
  assert.deepEqual(restores, [inherited]);
  await lease.sync();
  assert.deepEqual(restores, [inherited, inherited]);
  assert.equal(failed, 1);
  release();
  await lease.idle();
  const unavailable = createQRBrightnessLease({
    foreground: () => true,
    async read() { return { kind: 'activity', value: NaN }; },
    async boost() { assert.fail('Missing baseline'); },
    async restore() { assert.fail('Missing baseline'); },
  });
  unavailable.acquire(() => { failed++; });
  await unavailable.idle();
  assert.equal(failed, 2);
});

test('device authentication requires supported enrollment and never turns cancellation into a grant', async () => {
  const android = { platform: 'android', androidApi: 35, hardware: false, enrolled: 'credential' };
  assert.deepEqual(vaultAuthenticationPolicy(android), { allowDeviceFallback: true });
  assert.throws(() => vaultAuthenticationPolicy({ ...android, androidApi: 29 }), { code: 'authentication_unavailable' });
  assert.deepEqual(vaultAuthenticationPolicy({ ...android, androidApi: 29, hardware: true, enrolled: 'strong' }),
    { allowDeviceFallback: false });
  assert.throws(() => vaultAuthenticationPolicy({ ...android, enrolled: 'none' }), { code: 'authentication_unavailable' });
  const signal = new AbortController().signal;
  await assert.rejects(confirmVaultAuthentication(signal, async () => android, async () => ({ success: false, error: 'user_cancel' })),
    { code: 'authentication_cancelled' });
  assert.equal(await confirmVaultAuthentication(signal, async () => android, async () => ({ success: false, error: 'authentication_failed' })), false);
});

test('capture must be enabled before the protected read, and background clears an unlocked view immediately', async () => {
  const calls = [];
  const states = [];
  const session = createProtectedQrSession({
    canReveal: () => true,
    async protectCapture() { calls.push('capture'); return () => calls.push('release'); },
    async reveal(_signal, present) { calls.push('authenticate/read'); present('fixture'); },
    publish(state) { states.push(state.kind); },
  });
  await session.unlock();
  assert.deepEqual(calls, ['capture', 'authenticate/read']);
  assert.deepEqual(states, ['authenticating', 'unlocked']);
  session.interrupt('background');
  assert.deepEqual(calls, ['capture', 'authenticate/read', 'release']);
  assert.equal(states.at(-1), 'locked');
  await session.unlock();
  assert.equal(calls.filter((call) => call === 'authenticate/read').length, 2);
  session.revoke();
});

test('double taps and delayed results after blur cannot reopen a view', async () => {
  const prompt = deferred();
  const entered = deferred();
  let reads = 0;
  let releases = 0;
  const states = [];
  const session = createProtectedQrSession({
    canReveal: () => true,
    async protectCapture() { return () => { releases++; }; },
    async reveal(signal, present) {
      reads++;
      entered.resolve();
      await prompt.promise;
      assert.equal(signal.aborted, true);
      present('stale fixture');
    },
    publish(state) { states.push(state.kind); },
  });
  const opening = session.unlock();
  await entered.promise;
  await session.unlock();
  session.interrupt('background');
  prompt.resolve();
  await opening;
  assert.equal(reads, 1);
  assert.equal(releases, 1);
  assert.deepEqual(states, ['authenticating', 'locked']);
});

test('capture failure and missing secret stay locked without publishing a payload', async () => {
  for (const failedCapture of [true, false]) {
    const states = [];
    const session = createProtectedQrSession({
      canReveal: () => true,
      async protectCapture() {
        if (failedCapture) throw new VaultError('capture_unavailable', 'Cannot protect screen');
        return () => {};
      },
      async reveal() {
        assert.equal(failedCapture, false);
        throw new VaultError('secret_unavailable', 'Delete and recreate this code');
      },
      publish(state) { states.push(state.kind); },
    });
    await session.unlock();
    assert.deepEqual(states, ['authenticating', 'error']);
  }
});

test('revoking a pending capture lease releases it and never starts authentication', async () => {
  const capture = deferred();
  let releases = 0;
  const states = [];
  const session = createProtectedQrSession({
    canReveal: () => true,
    protectCapture: () => capture.promise,
    async reveal() { assert.fail('A dismissed viewer started authentication'); },
    publish(state) { states.push(state.kind); },
  });
  const opening = session.unlock();
  session.revoke();
  capture.resolve(() => { releases++; });
  await opening;
  assert.equal(releases, 1);
  assert.deepEqual(states, ['authenticating', 'locked']);
});
