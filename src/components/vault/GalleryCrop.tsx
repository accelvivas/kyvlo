import { useRef, useState } from 'react';
import { Image, Modal, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GlassAction } from '@/components/common/GlassAction';
import { theme } from '@/constants/theme';
import { fullRegion, type CropRegion } from '@/utils/galleryDecode';
import type { GalleryImage } from '@/utils/vaultGallery';

const initialCrop = { x: 0.1, y: 0.15, width: 0.8, height: 0.7 };
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function adjust(region: CropRegion, dx: number, dy: number, grow = 0): CropRegion {
  const width = clamp(region.width + grow, 0.12, 1);
  const height = clamp(region.height + grow, 0.12, 1);
  return {
    x: clamp(region.x + dx - (width - region.width) / 2, 0, 1 - width),
    y: clamp(region.y + dy - (height - region.height) / 2, 0, 1 - height),
    width, height,
  };
}

export function GalleryCrop({ source, onCancel, onApply }: {
  source: GalleryImage; onCancel: () => void; onApply: (region: CropRegion) => void;
}) {
  const [region, setRegion] = useState(initialCrop);
  const [failed, setFailed] = useState(false);
  const latest = useRef(region);
  const dragStart = useRef({ region, x: 0, y: 0 });
  const { width, height } = useWindowDimensions();
  const scale = Math.min(Math.max(1, width - theme.spacing.xl * 2) / source.width, Math.max(1, height * 0.44) / source.height);
  const imageWidth = source.width * scale;
  const imageHeight = source.height * scale;
  function update(next: CropRegion) {
    latest.current = next;
    setRegion(next);
  }

  return (
    <Modal visible presentationStyle="fullScreen" animationType="none" onRequestClose={onCancel}>
      <SafeAreaView style={styles.page} accessibilityViewIsModal>
        <ScrollView contentContainerStyle={styles.content}>
          <Text accessibilityRole="header" style={styles.title}>Crop QR</Text>
          <Text style={styles.hint}>Move and resize the box so the whole QR and the blank margin around it fit inside.</Text>
          <View style={[styles.imageFrame, { width: imageWidth, height: imageHeight }]}>
            <Image source={{ uri: source.uri }} resizeMode="contain" style={StyleSheet.absoluteFill}
              accessibilityLabel="Original image for cropping" onError={() => setFailed(true)} />
            {!failed && <View
              onStartShouldSetResponder={() => true}
              onResponderTerminationRequest={() => false}
              onResponderGrant={({ nativeEvent }) => {
                dragStart.current = { region: latest.current, x: nativeEvent.pageX, y: nativeEvent.pageY };
              }}
              onResponderMove={({ nativeEvent }) => {
                const start = dragStart.current;
                update(adjust(start.region, (nativeEvent.pageX - start.x) / imageWidth, (nativeEvent.pageY - start.y) / imageHeight));
              }}
              style={[styles.selection, {
                left: region.x * imageWidth, top: region.y * imageHeight,
                width: region.width * imageWidth, height: region.height * imageHeight,
              }]} />}
          </View>
          {failed ? <Text accessibilityLiveRegion="polite" style={styles.error}>This image cannot be opened for cropping.</Text> : (
            <>
              <View style={styles.actions}>
                <GlassAction label="Move left" onPress={() => update(adjust(latest.current, -0.04, 0))} />
                <GlassAction label="Move right" onPress={() => update(adjust(latest.current, 0.04, 0))} />
                <GlassAction label="Move up" onPress={() => update(adjust(latest.current, 0, -0.04))} />
                <GlassAction label="Move down" onPress={() => update(adjust(latest.current, 0, 0.04))} />
                <GlassAction label="Larger" onPress={() => update(adjust(latest.current, 0, 0, 0.08))} />
                <GlassAction label="Smaller" onPress={() => update(adjust(latest.current, 0, 0, -0.08))} />
                <GlassAction label="Reset crop" onPress={() => update(fullRegion)} />
              </View>
              <GlassAction label="Scan crop" primary onPress={() => onApply(latest.current)} />
            </>
          )}
          <GlassAction label="Cancel crop" onPress={onCancel} />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: theme.colors.background },
  content: { padding: theme.spacing.lg, gap: theme.spacing.md },
  title: { ...theme.typography.title, color: theme.colors.text },
  hint: { ...theme.typography.body, color: theme.colors.textMuted },
  error: { ...theme.typography.body, color: theme.colors.error },
  imageFrame: { alignSelf: 'center', backgroundColor: theme.colors.surface },
  selection: { position: 'absolute', borderWidth: 2, borderColor: theme.colors.focus, backgroundColor: theme.glass.secondaryTint },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs },
});
