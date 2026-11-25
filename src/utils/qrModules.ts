import { create } from 'qrcode';

export function qrModules(value: string, quietZone: number) {
  const { data, size } = create(value, { errorCorrectionLevel: 'M' }).modules;
  let path = '';
  for (let row = 0; row < size; row++) {
    let start = -1;
    for (let column = 0; column <= size; column++) {
      const dark = column < size && data[row * size + column];
      if (dark && start === -1) start = column;
      if (!dark && start !== -1) {
        const width = column - start;
        path += 'M' + (start + quietZone) + ' ' + (row + quietZone) + 'h' + width + 'v1h-' + width + 'z';
        start = -1;
      }
    }
  }
  return { path, extent: size + 2 * quietZone };
}

export function qrPixelSize(available: number, pixelRatio: number, extent: number) {
  const pixelsPerModule = Math.floor(Math.floor(available * pixelRatio) / extent);
  return Math.max(0, pixelsPerModule) * extent / pixelRatio;
}
