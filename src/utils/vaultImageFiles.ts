import { CryptoDigestAlgorithm, digest } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { Image } from 'react-native';

import type { VaultFiles } from '../db/vaultRepo';
import { VaultError } from '../db/vaultSecrets';
import { VAULT_IMAGE_BYTES, VAULT_IMAGE_PIXELS } from './vaultPolicy';
import { isVaultPickerImage, managedVaultImageName } from './vaultImagePaths';

const FOLDER = 'kyvlo-vault-images';
const imageError = () => new VaultError('image_unavailable', 'The image is missing, unreadable, or unsupported. Choose a new image.');
const limitError = () => new VaultError('image_too_large', 'Choose an image under 12 MB and 24 megapixels.');
const spaceError = () => new VaultError('disk_space', 'There is not enough free storage to preserve this image.');

function directory() { return new Directory(Paths.document, FOLDER); }

function managedFile(uri: string) {
  const name = managedVaultImageName(uri, directory().uri);
  if (!name) throw imageError();
  return new File(directory(), name);
}

function extension(bytes: Uint8Array) {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to));
  if (bytes[0] === 0x89 && ascii(1, 4) === 'PNG' && bytes[4] === 13 && bytes[5] === 10 &&
      bytes[6] === 26 && bytes[7] === 10) return 'png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpg';
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp';
  if (ascii(4, 8) === 'ftyp' && /^(heic|heix|hevc|mif1)$/.test(ascii(8, 12))) return 'heic';
  throw imageError();
}

export async function inspectVaultImage(uri: string, dimensions?: { width: number; height: number }) {
  if (!uri.startsWith('file://')) throw imageError();
  try {
    const file = new File(uri);
    if (!file.exists || file.size <= 0) throw imageError();
    if (file.size > VAULT_IMAGE_BYTES ||
        (dimensions && dimensions.width * dimensions.height > VAULT_IMAGE_PIXELS)) throw limitError();
    const handle = file.open();
    let suffix: string;
    try { suffix = extension(await handle.readBytes(16)); } finally { handle.close(); }
    const size = await Image.getSize(uri);
    if (size.width <= 0 || size.height <= 0) throw imageError();
    if (size.width * size.height > VAULT_IMAGE_PIXELS) throw limitError();
    return { file, suffix };
  } catch (error) {
    if (error instanceof VaultError) throw error;
    throw imageError();
  }
}

export async function inspectVaultPickerImage(uri: string, width: number, height: number) {
  if (!uri.startsWith('file://') || !Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0) {
    throw new VaultError('image_unavailable', 'The selected image could not be opened. Choose another photo.');
  }
  try {
    const file = new File(uri);
    if (!file.exists || file.size <= 0) throw imageError();
    if (file.size > VAULT_IMAGE_BYTES || width * height > VAULT_IMAGE_PIXELS) throw limitError();
    const handle = file.open();
    try {
      const header = await handle.readBytes(16);
      try { extension(header); return true; }
      catch { return false; } // Other formats can be decoded, but cannot be preserved by the vault.
    } finally { handle.close(); }
  } catch (error) {
    if (error instanceof VaultError && error.code === 'image_too_large') throw error;
    throw new VaultError('image_unavailable', 'The selected image could not be opened. Choose another photo.');
  }
}

export function releaseVaultPickerImage(uri: string) {
  try {
    // Only remove generated picker copies under this app's cache, never a gallery source.
    if (!isVaultPickerImage(uri, Paths.cache.uri)) return;
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // The OS owns cache eviction. A denied cleanup never permits a copy to documents.
  }
}

export function releaseGalleryProcessingImage(uri: string) {
  try {
    const prefix = new Directory(Paths.cache, 'ImageManipulator').uri.replace(/\/$/, '') + '/';
    if (!uri.startsWith(prefix) || !/^[a-f0-9-]+\.png$/i.test(uri.slice(prefix.length))) return;
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // Cache cleanup is best-effort if the filesystem is no longer available.
  }
}

export async function resolveVaultImage(uri: string) {
  return (await inspectVaultImage(managedFile(uri).uri)).file.uri;
}

export const vaultImageFiles: VaultFiles = {
  async plan(sourceUri, id) {
    if (!isVaultPickerImage(sourceUri, Paths.cache.uri)) throw imageError();
    const { file, suffix } = await inspectVaultImage(sourceUri);
    const destination = new File(directory(), `${id}.${suffix}`);
    if (!managedVaultImageName(destination.uri, directory().uri)) throw imageError();
    return {
      uri: destination.uri,
      async copy() {
        const spareBytes = 1024 * 1024;
        const bytes = file.size;
        if (bytes <= 0 || !file.exists) throw imageError();
        if (Paths.availableDiskSpace < bytes + spareBytes) throw spaceError();
        directory().create({ idempotent: true, intermediates: true });
        await file.copy(destination, { overwrite: false });
        if (!destination.exists || destination.size !== bytes) throw imageError();
      },
      async fingerprint() {
        const encoded = new Uint8Array(await digest(CryptoDigestAlgorithm.SHA256, await file.bytes()));
        return [...encoded].map((value) => value.toString(16).padStart(2, '0')).join('');
      },
    };
  },
  async remove(uri) {
    const file = managedFile(uri);
    if (file.exists) file.delete();
  },
};
