import { Camera } from 'expo-camera';
import { launchImageLibraryAsync, UIImagePickerPreferredAssetRepresentationMode } from 'expo-image-picker';
import { Platform } from 'react-native';

import { VaultError } from '../db/vaultSecrets';
import { decodedGalleryQr, type GalleryChoice } from './vaultDraft';
import { inspectVaultImage, releaseVaultPickerImage } from './vaultImageFiles';
import { needsVaultProtection, suggestedVaultCategory } from './vaultPolicy';

type Result = { kind: 'cancelled' } | { kind: 'multiple' } | { kind: 'ready'; choice: GalleryChoice };

export async function pickVaultGalleryImage(): Promise<Result> {
  if (Platform.OS === 'web') throw new VaultError('image_unavailable', 'Gallery QR import is available on Android and iOS.');
  let cachedUri: string | undefined;
  let transfer = false;
  try {
    const picked = await launchImageLibraryAsync({
      mediaTypes: ['images'], allowsEditing: false, allowsMultipleSelection: false,
      preferredAssetRepresentationMode: UIImagePickerPreferredAssetRepresentationMode.Current,
      quality: 1, exif: false, base64: false,
    });
    if (picked.canceled) return { kind: 'cancelled' };
    const asset = picked.assets[0];
    if (!asset) throw new VaultError('image_unavailable', 'The photo picker did not return an image.');
    cachedUri = asset.uri;
    await inspectVaultImage(asset.uri, asset);
    let decoded;
    try {
      decoded = decodedGalleryQr(await Camera.scanFromURLAsync(asset.uri, ['qr']));
    } catch {
      throw new VaultError('image_unavailable', 'This image could not be checked for a QR. Try a clear screenshot.');
    }
    if (decoded.kind === 'multiple') return { kind: 'multiple' };
    if (decoded.kind === 'one' && needsVaultProtection(decoded.payload, suggestedVaultCategory(decoded.payload))) {
      return { kind: 'ready', choice: { kind: 'one', payload: decoded.payload } };
    }
    transfer = true;
    return { kind: 'ready', choice: { ...decoded, uri: asset.uri } };
  } catch (error) {
    if (error instanceof VaultError) throw error;
    throw new VaultError('image_unavailable', 'Couldn’t open the photo. Check device restrictions or choose another image.');
  } finally {
    if (cachedUri && !transfer) releaseVaultPickerImage(cachedUri);
  }
}
