export type ProtocolStatus = 'VALID' | 'EMPTY' | 'UNSUPPORTED' | 'MALFORMED' | 'OVER_LIMIT' | 'DANGEROUS';
export type ProtocolFailure = { [S in Exclude<ProtocolStatus, 'VALID'>]: {
  status: S;
  message: string;
  field?: string;
} }[Exclude<ProtocolStatus, 'VALID'>];
export type ProtocolResult<T> = { status: 'VALID'; value: T } | ProtocolFailure;

export const valid = <T>(value: T): ProtocolResult<T> => ({ status: 'VALID', value });
export function failure(status: ProtocolFailure['status'], message: string, field?: string): ProtocolFailure {
  return { status, message, field };
}

export const QR_SCAN_BYTE_LIMIT = 8192;
export const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;

// Counts Unicode scalar values without depending on a platform-specific encoder.
export function utf8Bytes(value: string): number {
  let size = 0;
  for (const char of value) {
    const code = char.codePointAt(0)!;
    if (code >= 0xd800 && code <= 0xdfff) return Infinity;
    size += code <= 0x7f ? 1 : code <= 0x7ff ? 2 : code <= 0xffff ? 3 : 4;
  }
  return size;
}

export function inspectPayload(input: string, limit = QR_SCAN_BYTE_LIMIT): ProtocolFailure | null {
  if (input.length > limit) return failure('OVER_LIMIT', 'This payload is too large.');
  if (!input.trim()) return failure('EMPTY', 'Enter or scan a value first.');
  const bytes = utf8Bytes(input);
  if (!Number.isFinite(bytes)) return failure('MALFORMED', 'The payload contains invalid Unicode.');
  if (bytes > limit) return failure('OVER_LIMIT', 'This payload is too large.');
  return null;
}
