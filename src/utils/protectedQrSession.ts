import { VaultError } from '../db/vaultSecrets';
import { utf8Bytes } from './protocolResult';
import { VAULT_QR_BYTES } from './vaultPolicy';

export type ProtectedQrState =
  | { kind: 'locked' | 'authenticating' }
  | { kind: 'unlocked'; payload: string }
  | { kind: 'error'; message: string };

type Dependencies = {
  canReveal(): boolean;
  protectCapture(): Promise<() => void>;
  reveal(signal: AbortSignal, present: (payload: string | null) => void): Promise<void>;
  publish(state: ProtectedQrState): void;
};

export function createProtectedQrSession(deps: Dependencies) {
  type Attempt = { controller: AbortController; release?: () => void; unlocked: boolean };
  let current: Attempt | null = null;

  function revoke(state: ProtectedQrState = { kind: 'locked' }) {
    const previous = current;
    current = null;
    deps.publish(state);
    previous?.controller.abort();
    previous?.release?.();
  }

  async function unlock() {
    if (current || !deps.canReveal()) return;
    const attempt: Attempt = { controller: new AbortController(), unlocked: false };
    current = attempt;
    deps.publish({ kind: 'authenticating' });
    try {
      const release = await deps.protectCapture();
      if (current !== attempt) { release(); return; }
      attempt.release = release;
      if (!deps.canReveal()) { revoke(); return; }
      await deps.reveal(attempt.controller.signal, (payload) => {
        if (current !== attempt) return;
        if (!payload || !deps.canReveal()) { revoke(); return; }
        if (utf8Bytes(payload) > VAULT_QR_BYTES) {
          revoke({ kind: 'error', message: 'This QR is too dense to display. Delete it and recreate it with shorter content.' });
          return;
        }
        attempt.unlocked = true;
        deps.publish({ kind: 'unlocked', payload });
      });
    } catch (error) {
      if (current !== attempt) return;
      const reason = error instanceof VaultError ? error.message : 'The code remains locked. Try authenticating again.';
      revoke({ kind: 'error', message: reason });
    }
  }

  return {
    unlock,
    revoke,
    interrupt(state: string) {
      // Native prompts may temporarily remove window focus. Actual background always cancels.
      if (state === 'background' || (state !== 'active' && current?.unlocked)) revoke();
    },
  };
}
