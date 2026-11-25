import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback } from 'react';

import { useRouteData } from '@/hooks/useRouteData';
import { routeId } from '@/utils/routeId';

import { Screen } from './Screen';
import { ScreenState } from './ScreenState';

export function leaveRoute(fallback: Href) {
  if (router.canGoBack()) router.back();
  else router.replace(fallback);
}

type Props = {
  loadTitle: (id: string) => Promise<string | null>;
  label: string;
  fallback: Href;
  detail: string;
};

export function RecordShell(props: Props) {
  const { id } = useLocalSearchParams<{ id?: string | string[] }>();
  const value = routeId(id);
  return value ? <RecordContent key={value} {...props} id={value} /> : <MissingRecord {...props} />;
}

function RecordContent({ id, loadTitle, label, fallback, detail }: Props & { id: string }) {
  const load = useCallback(() => loadTitle(id), [id, loadTitle]);
  const { result, retry } = useRouteData(load);

  if (result.status === 'ready' && result.value === null) return <MissingRecord label={label} fallback={fallback} />;
  return (
    <Screen>
      {result.status === 'loading' && <ScreenState kind="loading" title={`Opening ${label.toLowerCase()}`} />}
      {result.status === 'error' && (
        <ScreenState kind="error" title="Couldn’t open this item" detail="Try reading it from local storage again."
          action={{ label: 'Try again', onPress: retry }} />
      )}
      {result.status === 'ready' && <ScreenState kind="empty" title={result.value || label} detail={detail} />}
    </Screen>
  );
}

function MissingRecord({ label, fallback }: Pick<Props, 'label' | 'fallback'>) {
  return (
    <Screen>
      <ScreenState kind="error" title={`${label} not found`} detail="This link is incomplete or the item is no longer on this device."
        action={{ label: 'Go back', onPress: () => leaveRoute(fallback) }} />
    </Screen>
  );
}
