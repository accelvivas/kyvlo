export function scannedQrPayload(result: { raw?: unknown; data?: unknown }) {
  if (typeof result.raw === 'string' && result.raw.trim()) return result.raw;
  return typeof result.data === 'string' ? result.data : '';
}
