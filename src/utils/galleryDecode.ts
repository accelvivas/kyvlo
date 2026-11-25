import jsQR from 'jsqr';
import { decode, toRGBA8 } from 'upng-js';

import { VaultError } from '../db/vaultSecrets';
import { decodedGalleryQr } from './vaultDraft';

export type ImageSize = { width: number; height: number };
export type PickedImage = ImageSize & { uri: string };
export type CropRegion = ImageSize & { x: number; y: number };
export const fullRegion: CropRegion = { x: 0, y: 0, width: 1, height: 1 };
type Detection = ReturnType<typeof decodedGalleryQr>;
export type GalleryDetection = Exclude<Detection, { kind: 'one' }> |
  { kind: 'one'; payload: string; wholeImage: boolean } |
  { kind: 'cancelled' } | { kind: 'error'; reason: 'format' | 'decoder' | 'storage' | 'limit' };

export const MAX_DECODE_EDGE = 1800;

export function selectedGalleryAsset(result: { canceled: boolean; assets: readonly PickedImage[] | null }) {
  if (result.canceled) return null;
  const asset = result.assets?.[0];
  if (!asset?.uri) throw new VaultError('image_unavailable', 'The photo picker did not return a readable image.');
  return asset;
}

export function pixelCrop(region: CropRegion, size: ImageSize) {
  const originX = Math.max(0, Math.min(size.width - 1, Math.floor(region.x * size.width)));
  const originY = Math.max(0, Math.min(size.height - 1, Math.floor(region.y * size.height)));
  return {
    originX, originY,
    width: Math.max(1, Math.min(size.width, Math.ceil((region.x + region.width) * size.width)) - originX),
    height: Math.max(1, Math.min(size.height, Math.ceil((region.y + region.height) * size.height)) - originY),
  };
}

export function focusedRegions({ width, height }: ImageSize): CropRegion[] {
  const vertical = height >= width;
  return [0.05, 0.23, 0.41].map((start) => vertical
    ? { x: 0.04, y: start, width: 0.92, height: 0.54 }
    : { x: start, y: 0.04, width: 0.54, height: 0.92 });
}

export function scanGalleryPng(bytes: Uint8Array): Detection {
  if (bytes.byteLength < 33) throw new Error('Truncated normalized PNG.');
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = header.getUint32(16);
  const height = header.getUint32(20);
  if (header.getUint32(0) !== 0x89504e47 || header.getUint32(4) !== 0x0d0a1a0a ||
      header.getUint32(12) !== 0x49484452 || !width || !height || width > MAX_DECODE_EDGE || height > MAX_DECODE_EDGE) {
    throw new Error('Unexpected normalized PNG format.');
  }
  const buffer = bytes.buffer instanceof ArrayBuffer && bytes.byteLength === bytes.buffer.byteLength
    ? bytes.buffer : new Uint8Array(bytes).buffer;
  const png = decode(buffer);
  // This path receives static PNGs saved by the normalizer, never the original file.
  if (!png.data || png.frames.length) throw new Error('Expected one normalized PNG frame.');
  const pixels = new Uint8ClampedArray(toRGBA8(png)[0]);
  for (let index = 0; index < pixels.length; index += 4) {
    const opacity = pixels[index + 3] / 255;
    if (opacity === 1) continue;
    pixels[index] = 255 + (pixels[index] - 255) * opacity;
    pixels[index + 1] = 255 + (pixels[index + 1] - 255) * opacity;
    pixels[index + 2] = 255 + (pixels[index + 2] - 255) * opacity;
    pixels[index + 3] = 255;
  }
  const code = jsQR(pixels, width, height);
  if (!code?.data.trim()) {
    // Multiple finder patterns can prevent jsQR from locating even the first code.
    // Search two overlapping halves before treating a decoded frame as empty.
    const vertical = height >= width;
    const halves = vertical
      ? [{ x: 0, y: 0, width: 1, height: 0.58 }, { x: 0, y: 0.42, width: 1, height: 0.58 }]
      : [{ x: 0, y: 0, width: 0.58, height: 1 }, { x: 0.42, y: 0, width: 0.58, height: 1 }];
    const matches = halves.flatMap((region) => {
      const crop = pixelCrop(region, { width, height });
      const tile = new Uint8ClampedArray(crop.width * crop.height * 4);
      for (let row = 0; row < crop.height; row++) {
        const start = ((row + crop.originY) * width + crop.originX) * 4;
        tile.set(pixels.subarray(start, start + crop.width * 4), row * crop.width * 4);
      }
      const match = jsQR(tile, crop.width, crop.height);
      if (!match?.data.trim()) return [];
      const corner = match.location.topLeftCorner;
      return [{ payload: match.data, x: crop.originX + corner.x, y: crop.originY + corner.y }];
    });
    const [first, second] = matches;
    if (!first) return { kind: 'none' };
    if (second && (second.payload !== first.payload || Math.hypot(second.x - first.x, second.y - first.y) > 8)) {
      return { kind: 'multiple' };
    }
    return { kind: 'one', payload: first.payload };
  }

  // Remove the first symbol in memory so a successful fallback can also reject multiple codes.
  const { topLeftCorner, topRightCorner, bottomLeftCorner, bottomRightCorner } = code.location;
  const corners = [topLeftCorner, topRightCorner, bottomLeftCorner, bottomRightCorner];
  const left = Math.max(0, Math.floor(Math.min(...corners.map(({ x }) => x))));
  const right = Math.min(width, Math.ceil(Math.max(...corners.map(({ x }) => x))));
  const top = Math.max(0, Math.floor(Math.min(...corners.map(({ y }) => y))));
  const bottom = Math.min(height, Math.ceil(Math.max(...corners.map(({ y }) => y))));
  for (let y = top; y < bottom; y++) pixels.fill(255, (y * width + left) * 4, (y * width + right) * 4);
  return jsQR(pixels, width, height)?.data.trim()
    ? { kind: 'multiple' }
    : { kind: 'one', payload: code.data };
}

type PreparedImage = {
  size: ImageSize;
  render: (region: CropRegion) => Promise<string>;
  release: () => void;
};
type Decoder = {
  scanNative: (uri: string) => Promise<unknown>;
  prepare: (uri: string) => Promise<PreparedImage>;
  readBytes: (uri: string) => Promise<Uint8Array>;
  remove: (uri: string) => void;
};

export async function decodeGalleryImage(uri: string, decoder: Decoder, signal: AbortSignal, manual?: CropRegion): Promise<GalleryDetection> {
  async function native(uri: string): Promise<Detection | undefined> {
    try { return decodedGalleryQr(await decoder.scanNative(uri)); }
    catch { return undefined; }
  }

  if (signal.aborted) return { kind: 'cancelled' };
  if (!manual) {
    const original = await native(uri);
    if (signal.aborted) return { kind: 'cancelled' };
    if (original?.kind === 'one') return { ...original, wholeImage: true };
    if (original?.kind === 'multiple') return original;
  }
  let image: PreparedImage | undefined;
  let reason: Extract<GalleryDetection, { kind: 'error' }>['reason'] = 'format';
  let scanned = false;
  try {
    image = await decoder.prepare(uri);
    const regions = manual ? [manual] : [fullRegion, ...focusedRegions(image.size)];
    let croppedPayload: string | undefined;
    for (const region of regions) {
      if (signal.aborted) return { kind: 'cancelled' };
      let temporary: string | undefined;
      try {
        temporary = await image.render(region);
        if (signal.aborted) return { kind: 'cancelled' };
        const normalized = await native(temporary);
        if (signal.aborted) return { kind: 'cancelled' };
        if (normalized?.kind === 'multiple') return normalized;
        let local: Detection | undefined;
        try {
          // Yield to navigation/background events before synchronous pixel decoding.
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
          if (signal.aborted) return { kind: 'cancelled' };
          const bytes = await decoder.readBytes(temporary);
          if (signal.aborted) return { kind: 'cancelled' };
          local = scanGalleryPng(bytes);
          scanned ||= region === fullRegion || Boolean(manual);
        } catch { reason = 'decoder'; }
        if (local?.kind === 'multiple' || (normalized?.kind === 'one' && local?.kind === 'one' && normalized.payload !== local.payload)) {
          return { kind: 'multiple' };
        }
        const found = normalized?.kind === 'one' ? normalized : local;
        if (found?.kind !== 'one') continue;
        if (region === fullRegion || manual) return { ...found, wholeImage: region === fullRegion };
        if (croppedPayload && croppedPayload !== found.payload) return { kind: 'multiple' };
        croppedPayload = found.payload;
      } catch (error) {
        reason = error instanceof VaultError && error.code === 'disk_space' ? 'storage' : 'format';
        if (reason === 'storage') break;
      } finally {
        if (temporary) decoder.remove(temporary);
      }
    }
    if (signal.aborted) return { kind: 'cancelled' };
    if (croppedPayload) return { kind: 'one', payload: croppedPayload, wholeImage: false };
  } catch (error) {
    if (error instanceof VaultError) {
      if (error.code === 'disk_space') reason = 'storage';
      if (error.code === 'image_too_large') reason = 'limit';
    }
  } finally {
    image?.release();
  }
  if (signal.aborted) return { kind: 'cancelled' };
  return scanned && reason !== 'storage' ? { kind: 'none' } : { kind: 'error', reason };
}
