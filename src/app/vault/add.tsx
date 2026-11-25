import { GlassSurface } from '@/components/common/GlassSurface';
import { Screen } from '@/components/common/Screen';
import { ScreenState } from '@/components/common/ScreenState';
import { theme } from '@/constants/theme';

export default function AddVaultItemScreen() {
  return (
    <Screen keyboard>
      <GlassSurface variant="modal" style={{ paddingHorizontal: theme.spacing.md }}>
        <ScreenState kind="empty" title="Save a QR for later"
          detail="QR creation and import will be available in a later phase." />
      </GlassSurface>
    </Screen>
  );
}
