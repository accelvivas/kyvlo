import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';

type Result<T> = { status: 'loading' } | { status: 'error' } | { status: 'ready'; value: T };

// Only for read-only navigation metadata. Protected content needs its own revocable viewer.
export function useRouteData<T>(load: () => Promise<T>) {
  const [completion, setCompletion] = useState<{ attempt: number; result: Result<T> }>();
  const [attempt, setAttempt] = useState(0);
  const retry = () => setAttempt((previous) => previous + 1);
  const updateReady = (update: (value: T) => T) => {
    setCompletion((current) => current?.result.status === 'ready'
      ? { ...current, result: { status: 'ready', value: update(current.result.value) } } : current);
  };

  useFocusEffect(useCallback(() => {
    let owned = true;
    void load().then(
      (value) => { if (owned) setCompletion({ attempt, result: { status: 'ready', value } }); },
      () => { if (owned) setCompletion({ attempt, result: { status: 'error' } }); },
    );
    return () => { owned = false; };
  }, [load, attempt]));

  const result: Result<T> = completion?.attempt === attempt ? completion.result : { status: 'loading' };
  return { result, retry, updateReady };
}
