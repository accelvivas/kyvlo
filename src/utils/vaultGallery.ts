import { Camera } from 'expo-camera';
import { File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { launchImageLibraryAsync } from 'expo-image-picker';
import { AppState, Platform } from 'react-native';

import { VaultError } from '../db/vaultSecrets';
import { decodeGalleryImage, MAX_DECODE_EDGE, pixelCrop, selectedGalleryAsset, type CropRegion, type GalleryDetection, type PickedImage } from './galleryDecode';
import { inspectVaultPickerImage, releaseGalleryProcessingImage, releaseVaultPickerImage } from './vaultImageFiles';
import { VAULT_IMAGE_PIXELS } from './vaultPolicy';

export type GalleryImage = PickedImage & { canPreserveFormat: boolean };

export async function pickVaultGalleryImage({ crop = false } = {}): Promise<GalleryImage | null> {
  if (Platform.OS === 'web') throw new VaultError('image_unavailable', 'Gallery QR import is available on Android and iOS.');
  let uri: string | undefined;
  try {
    const picked = await launchImageLibraryAsync({
      mediaTypes: ['images'], allowsEditing: crop, allowsMultipleSelection: false,
      quality: 1, exif: false, base64: false,
    });
    const asset = selectedGalleryAsset(picked);
    if (!asset) return null;
    uri = asset.uri;
    const canPreserveFormat = await inspectVaultPickerImage(uri, asset.width, asset.height);
    return { uri, width: asset.width, height: asset.height, canPreserveFormat };
  } catch (error) {
    if (uri) releaseVaultPickerImage(uri);
    if (error instanceof VaultError) throw error;
    const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
    if (/disk|space|write|copy/i.test(code)) {
      throw new VaultError('disk_space', 'Storage is unavailable for this photo. Free up space or choose another image.');
    }
    throw new VaultError('image_unavailable', 'Couldn’t open the selected photo. Choose another image.');
  }
}

// The Android picker can resolve before its activity returns focus to Expo Go.
export function waitForGalleryForeground() {
  if (AppState.currentState === 'active') return Promise.resolve(true);
  return new Promise<boolean>((resolve) => {
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') finish(true); });
    const timeout = setTimeout(() => finish(false), 1500);
    function finish(active: boolean) {
      clearTimeout(timeout);
      subscription.remove();
      resolve(active);
    }
  });
}

export function detectVaultGalleryImage(source: GalleryImage, signal: AbortSignal, manual?: CropRegion) {
  return decodeGalleryImage(source.uri, {
    scanNative: (uri) => Camera.scanFromURLAsync(uri, ['qr']),
    readBytes: async (uri) => new File(uri).bytes(),
    remove: releaseGalleryProcessingImage,
    async prepare(uri) {
      const load = ImageManipulator.manipulate(uri, { maxWidth: 4096, maxHeight: 4096 });
      let image;
      try { image = await load.renderAsync(); }
      finally { load.release(); }
      const { width, height } = image;
      if (width <= 0 || height <= 0 || width * height > VAULT_IMAGE_PIXELS) {
        image.release();
        throw new VaultError('image_too_large', 'Choose an image under 12 MB and 24 megapixels.');
      }
      return {
        size: { width, height },
        release: () => image.release(),
        async render(region) {
          const crop = pixelCrop(region, { width, height });
          const bound = Math.min(MAX_DECODE_EDGE, Math.max(crop.width, crop.height));
          const estimatedBytes = Math.min(crop.width * crop.height, bound * bound) * 4;
          if (Paths.availableDiskSpace < estimatedBytes + 2 * 1024 * 1024) {
            throw new VaultError('disk_space', 'Storage is unavailable for processing this image.');
          }
          const context = ImageManipulator.manipulate(image);
          try {
            if (crop.width !== width || crop.height !== height) context.crop(crop);
            if (crop.width > bound || crop.height > bound) {
              context.resize(crop.width >= crop.height ? { width: bound } : { height: bound });
            }
            const output = await context.renderAsync();
            try { return (await output.saveAsync({ format: SaveFormat.PNG })).uri; }
            catch { throw new VaultError('disk_space', 'Storage is unavailable for processing this image.'); }
            finally { output.release(); }
          } finally { context.release(); }
        },
      };
    },
  }, signal, manual);
}

export function galleryDetectionMessage(result: Exclude<GalleryDetection, { kind: 'one' | 'cancelled' }>) {
  if (result.kind === 'multiple') return 'Multiple QR codes detected. Crop around just one code and leave a margin.';
  if (result.kind === 'none') return 'QR not detected. Try cropping the QR area.';
  switch (result.reason) {
    case 'format': return 'This image format could not be processed. Try a PNG or JPEG screenshot.';
    case 'storage': return 'Storage is unavailable for processing this image. Free up space and retry.';
    case 'decoder': return 'The QR decoder could not complete the scan. Retry or choose another image.';
    case 'limit': return 'This image is too large. Choose an image under 12 MB and 24 megapixels.';
  }
}
