import { useState } from 'react';
import { Image, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { CardIcon, type CardIconName } from '@/components/cards/CardVisuals';
import { getBrandAsset, type BrandPlacement } from '@/constants/brandAssets';
import { theme } from '@/constants/theme';

const sizes = { small: { tile: 36, mark: 22 }, medium: { tile: 48, mark: 30 }, large: { tile: 60, mark: 38 } };
type LogoTile = { size: number; padding: number; maxWidth: number; maxHeight: number; backgroundColor: string };

export function BrandLogo({ brand, placement = 'destination', size = 'small', shape = 'rounded',
  framed = true, label, fallback = 'link', fallbackColor, style, tile }: {
  brand?: string;
  placement?: BrandPlacement;
  size?: keyof typeof sizes;
  shape?: 'rounded' | 'square';
  framed?: boolean;
  label?: string;
  fallback?: CardIconName;
  fallbackColor?: string;
  style?: StyleProp<ViewStyle>;
  tile?: LogoTile;
}) {
  const [failed, setFailed] = useState<number>();
  const asset = getBrandAsset(brand, placement);
  const visible = asset && asset.source !== failed ? asset : undefined;
  const dimensions = sizes[size];
  const mark = Math.max(dimensions.mark, visible?.minSize ?? 0);
  const tileSize = tile?.size ?? (framed ? Math.max(dimensions.tile, Math.ceil(mark * 1.5)) : mark);
  const available = tile ? tileSize - 2 * (tile.padding + (framed ? theme.border.width : 0)) : mark;
  // Keep the approved light field around artwork that needs it, even in a compact label.
  const surface = !!visible?.lightSurface;
  return (
    <View accessible={!!label} accessibilityLabel={label} accessibilityRole={label ? 'image' : undefined}
      accessibilityElementsHidden={!label} importantForAccessibility={label ? 'yes' : 'no-hide-descendants'}
      style={[styles.tile, framed && styles.frame, surface && styles.light,
        { width: tileSize, height: tileSize, borderRadius: shape === 'square' ? 0 : Math.round(tileSize * 0.26) },
        tile && { padding: tile.padding, backgroundColor: visible?.tileBackground ?? tile.backgroundColor }, style]}>
      {visible ? <Image accessible={false} source={visible.source} resizeMode="contain" fadeDuration={0}
        style={{ width: Math.min(available, tile?.maxWidth ?? mark), height: Math.min(available, tile?.maxHeight ?? mark),
          borderRadius: tile && shape !== 'square' && visible.roundedTileBacking ? theme.radius.md : 0 }}
        onError={() => setFailed(visible.source)} /> :
        <CardIcon name={fallback} size={Math.min(mark, 27)} color={fallbackColor ?? theme.colors.textMuted} />}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  frame: { backgroundColor: theme.cardDeck.control, borderWidth: theme.border.width, borderColor: theme.glass.border },
  light: { backgroundColor: theme.colors.brandMark },
});
