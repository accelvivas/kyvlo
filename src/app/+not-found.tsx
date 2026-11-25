import { leaveRoute } from '@/components/common/RecordShell';
import { Screen } from '@/components/common/Screen';
import { ScreenState } from '@/components/common/ScreenState';

export default function NotFoundScreen() {
  return (
    <Screen>
      <ScreenState kind="error" title="Page not found" detail="This link doesn’t point to an available screen."
        action={{ label: 'Go back', onPress: () => leaveRoute('/') }} />
    </Screen>
  );
}
