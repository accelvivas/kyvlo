import { CONTROL, failure, inspectPayload, utf8Bytes, valid, type ProtocolResult } from './protocolResult';

export type WifiSecurity = 'WPA' | 'WPA2' | 'WEP' | 'nopass';
export type WifiInput = { ssid: string; security: WifiSecurity; password?: string; hidden?: boolean };
export type WifiNetwork = WifiInput & { hidden: boolean; sensitive: boolean };

export const WIFI_EXPORT_BYTE_LIMIT = 512;
const SECURITY = new Set(['WPA', 'WPA2', 'WEP', 'nopass']);
const ESCAPABLE = '\\;,:\"';

function escape(value: string) {
  return value.replace(/[\\;,:\"]/g, '\\$&');
}

// More conservative than parsing: even a malformed WIFI envelope can contain a password.
export function isPasswordWifi(payload: string): boolean {
  const input = payload.trimStart();
  const header = /^WIFI[ \t]*:/i.exec(input);
  if (!header) return false;
  const fields = input.slice(header[0].length).match(/(?:\\[\s\S]|[^;\\]|\\$)+/g) ?? [];
  return fields.some((field) => /^\s*P\s*:[\s\S]+$/i.test(field));
}

function validateNetwork(input: WifiInput): ProtocolResult<WifiNetwork> {
  if (!input.ssid.length) return failure('EMPTY', 'Enter the network name.', 'ssid');
  if (!SECURITY.has(input.security)) return failure('UNSUPPORTED', 'This Wi-Fi security mode is unsupported.', 'security');
  if (input.security === 'nopass' && input.password) {
    return failure('DANGEROUS', 'Open networks cannot contain a password.', 'password');
  }
  if (input.security !== 'nopass' && !input.password) {
    return failure('MALFORMED', 'Enter the password for this protected network.', 'password');
  }
  for (const [field, value] of [['ssid', input.ssid], ['password', input.password ?? '']] as const) {
    if (CONTROL.test(value) || !Number.isFinite(utf8Bytes(value))) {
      return failure('MALFORMED', 'This Wi-Fi field contains invalid characters.', field);
    }
  }
  return valid({
    ssid: input.ssid,
    security: input.security,
    ...(input.password ? { password: input.password } : {}),
    hidden: input.hidden ?? false,
    sensitive: Boolean(input.password),
  });
}

export function serializeWifiQr(input: WifiInput): ProtocolResult<string> {
  const limit = () => failure('OVER_LIMIT', 'This network makes a dense QR. Shorten the network name or password.');
  if (input.ssid.length + (input.password?.length ?? 0) > WIFI_EXPORT_BYTE_LIMIT) return limit();
  const result = validateNetwork(input);
  if (result.status !== 'VALID') return result;
  const { ssid, security, password, hidden } = result.value;
  const fields = ['T:' + security, 'S:' + escape(ssid)];
  if (password !== undefined) fields.push('P:' + escape(password));
  if (hidden) fields.push('H:true');
  const payload = 'WIFI:' + fields.join(';') + ';;';
  return utf8Bytes(payload) <= WIFI_EXPORT_BYTE_LIMIT ? valid(payload) : limit();
}

export function parseWifiQr(input: string): ProtocolResult<WifiNetwork> {
  const problem = inspectPayload(input);
  if (problem) return problem;
  const malformed = () => failure('MALFORMED', 'The Wi-Fi QR has invalid fields or delimiters.');
  let rest = input.trimStart();
  if (!/^WIFI:/i.test(rest) || !rest.endsWith(';;') || CONTROL.test(input)) return malformed();
  rest = rest.slice(5);
  const fields = new Map<string, string>();
  while (rest !== ';') {
    const match = /^([A-Z]+):/i.exec(rest);
    if (!match) return malformed();
    const key = match[1].toUpperCase();
    if (fields.has(key)) return malformed();
    let value = '';
    let i = match[0].length;
    for (; i < rest.length && rest[i] !== ';'; i++) {
      const char = rest[i];
      if (char === '\\') {
        const escaped = rest[++i];
        if (!escaped || !ESCAPABLE.includes(escaped)) return malformed();
        value += escaped;
      } else {
        value += char;
      }
    }
    if (i >= rest.length) return malformed();
    fields.set(key, value);
    rest = rest.slice(i + 1);
  }
  if ([...fields.keys()].some((key) => !['T', 'S', 'P', 'H'].includes(key))) {
    return failure('UNSUPPORTED', 'This Wi-Fi QR uses unsupported fields.');
  }
  const mode = fields.get('T') ?? 'nopass';
  const security = mode.toLowerCase() === 'nopass' ? 'nopass' : mode.toUpperCase();
  if (!SECURITY.has(security)) return failure('UNSUPPORTED', 'This Wi-Fi security mode is unsupported.', 'security');
  const hidden = fields.get('H')?.toLowerCase();
  if (hidden !== undefined && hidden !== 'true' && hidden !== 'false') return malformed();
  if (!fields.get('S')?.length) return malformed();
  return validateNetwork({ ssid: fields.get('S')!, security: security as WifiSecurity, password: fields.get('P'), hidden: hidden === 'true' });
}
