import { CryptoDigestAlgorithm, digest } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { Image } from 'react-native';

import type { VaultFiles } from '../db/vaultRepo';
import { VaultError } from '../db/vaultSecrets';
import { VAULT_IMAGE_BYTES, VAULT_IMAGE_PIXELS } from './vaultPolicy';

const FOLDER = 'kyvlo-vault-images';
const FILE_NAME = /^vault-[a-z0-9-]+\.(png|jpg|webp|heic)$/i;
const imageError = () => new VaultError('image_unavailable', 'The image is missing, unreadable, or unsupported. Choose a new image.');
const limitError = () => new VaultError('image_too_large', 'Choose an image under 12 MB and 24 megapixels.');
const spaceError = () => new VaultError('disk_space', 'There is not enough free storage to preserve this image.');

function directory() { return new Directory(Paths.document, FOLDER); }

function managedFile(uri: string) {
  const prefix = directory().uri.replace(/\/$/, '') + '/';
  const name = uri.startsWith(prefix) ? uri.slice(prefix.length) : '';
  if (!FILE_NAME.test(name)) throw imageError();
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

export function releaseVaultPickerImage(uri: string) {
  try {
    // Only remove generated picker copies under this app's cache, never a gallery source.
    const prefix = Paths.cache.uri.replace(/\/$/, '') + '/';
    const name = uri.startsWith(prefix) ? uri.slice(prefix.length) : '';
    if (!/^(?:ImagePicker\/)?[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.[a-z0-9]+$/i.test(name)) return;
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // The OS owns cache eviction. A denied cleanup never permits a copy to documents.
  }
}

export async function resolveVaultImage(uri: string) {
  return (await inspectVaultImage(managedFile(uri).uri)).file.uri;
}

export const vaultImageFiles: VaultFiles = {
  async plan(sourceUri, id) {
    const { file, suffix } = await inspectVaultImage(sourceUri);
    const destination = new File(directory(), `${id}.${suffix}`);
    if (!FILE_NAME.test(destination.name)) throw imageError();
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
