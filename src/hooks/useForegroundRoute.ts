import { useIsFocused } from 'expo-router';
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

function subscribe(notify: () => void) {
  const subscription = AppState.addEventListener('change', notify);
  return () => subscription.remove();
}

function getActive() {
  return AppState.currentState === 'active';
}

export function useForegroundRoute() {
  const focused = useIsFocused();
  const active = useSyncExternalStore(subscribe, getActive, () => false);
  return focused && active;
}
