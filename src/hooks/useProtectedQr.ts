import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';

import type { VaultRepository } from '@/db/vaultRepo';
import { createProtectedQrSession, type ProtectedQrState } from '@/utils/protectedQrSession';
import { acquireProtectedScreen } from '@/utils/protectedScreenCapture';

export function useProtectedQr(repo: VaultRepository, id: string, enabled: boolean) {
  const current = useRef<ReturnType<typeof createProtectedQrSession> | null>(null);
  const [state, setState] = useState<ProtectedQrState>({ kind: 'locked' });

  useFocusEffect(useCallback(() => {
    if (!enabled) return;
    let focused = true;
    const session = createProtectedQrSession({
      canReveal: () => focused && AppState.currentState === 'active',
      protectCapture: acquireProtectedScreen,
      reveal: (signal, present) => repo.getSecret(id, signal, present),
      publish: setState,
    });
    current.current = session;
    const changes = AppState.addEventListener('change', session.interrupt);
    const blur = AppState.addEventListener('blur', () => session.interrupt('unfocused'));
    return () => {
      focused = false;
      current.current = null;
      session.revoke();
      changes.remove();
      blur.remove();
    };
  }, [enabled, id, repo]));

  return {
    state,
    unlock: () => current.current?.unlock(),
    revoke: () => current.current?.revoke(),
  };
}
