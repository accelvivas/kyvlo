import { CONTROL, failure, inspectPayload, utf8Bytes, valid, type ProtocolResult } from './protocolResult';
import { validateExternalUrl } from './urlSecurity';

export type StructuredName = { family?: string; given?: string; additional?: string; prefix?: string; suffix?: string };
export type VCard = {
  fullName: string;
  name: StructuredName;
  phones?: readonly string[];
  emails?: readonly string[];
  urls?: readonly string[];
  note?: string;
  title?: string;
};

const NAME_PARTS = ['family', 'given', 'additional', 'prefix', 'suffix'] as const;
export const VCARD_EXPORT_BYTE_LIMIT = 1024;
const BAD_TEXT = /[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f-\u009f]/;

function escapeText(value: string) {
  return value.replace(/\\/g, '\\\\').replace(/([;,])/g, '\\$1').replace(/\r\n|\r|\n/g, '\\n');
}

function fold(line: string) {
  let output = '';
  let bytes = 0;
  for (const char of line) {
    const size = utf8Bytes(char);
    if (bytes + size > 75) {
      output += '\r\n ';
      bytes = 1;
    }
    output += char;
    bytes += size;
  }
  return output;
}

function cleanField(value: string) {
  return value.length <= VCARD_EXPORT_BYTE_LIMIT && Number.isFinite(utf8Bytes(value)) && !BAD_TEXT.test(value);
}

function isContactValue(field: 'TEL' | 'EMAIL' | 'URL', value: string) {
  if (field === 'TEL') return /^\+?[0-9 ().-]+$/.test(value) && /\d/.test(value);
  if (field === 'EMAIL') {
    return /^[^%\s]+$/.test(value) && validateExternalUrl('mailto:' + value).status === 'VALID';
  }
  const result = validateExternalUrl(value);
  return result.status === 'VALID' && (result.value.scheme === 'http' || result.value.scheme === 'https');
}

export function serializeVCard(card: VCard): ProtocolResult<string> {
  if (!card.fullName.trim()) return failure('EMPTY', 'Enter a full name.', 'fullName');
  const parts = NAME_PARTS.map((part) => card.name[part] ?? '');
  const contacts = [
    ['TEL', card.phones ?? []], ['EMAIL', card.emails ?? []], ['URL', card.urls ?? []],
  ] as const;
  const fields = [card.fullName, ...parts, card.note ?? ''];
  if (fields.some((value) => value.length > VCARD_EXPORT_BYTE_LIMIT)) {
    return dense();
  }
  if (fields.some((value) => !cleanField(value))) return failure('MALFORMED', 'Remove invalid characters from the contact.');
  const lines = ['BEGIN:VCARD', 'VERSION:3.0', 'FN:' + escapeText(card.fullName), 'N:' + parts.map(escapeText).join(';')];
  for (const [field, values] of contacts) {
    if (values.length > 32) return dense();
    for (const value of values) {
      if (value.length > VCARD_EXPORT_BYTE_LIMIT) return dense();
      if (!cleanField(value) || CONTROL.test(value)) return failure('MALFORMED', 'This contact field contains invalid characters.', field);
      if (!value.trim()) continue;
      if (!isContactValue(field, value)) return failure('MALFORMED', 'This contact field has an invalid format.', field);
      lines.push(field + ':' + value);
    }
  }
  if (card.note?.trim()) lines.push('NOTE:' + escapeText(card.note));
  lines.push('END:VCARD');
  const payload = lines.map(fold).join('\r\n') + '\r\n';
  return utf8Bytes(payload) <= VCARD_EXPORT_BYTE_LIMIT ? valid(payload) : dense();
}

function dense() {
  return failure('OVER_LIMIT', 'This contact makes a dense QR. Shorten the note or remove optional fields.');
}

function readText(value: string, structured = false): string[] | null {
  const parts = [''];
  for (let i = 0; i < value.length; i++) {
    const char = value[i];
    if (char === '\\') {
      const escaped = value[++i];
      if (!escaped || !'\\;,nN'.includes(escaped)) return null;
      parts[parts.length - 1] += /n/i.test(escaped) ? '\n' : escaped;
    } else if (structured && char === ';') {
      parts.push('');
    } else {
      parts[parts.length - 1] += char;
    }
  }
  return parts;
}

export function parseVCard(input: string): ProtocolResult<VCard> {
  const problem = inspectPayload(input);
  if (problem) return problem;
  const normalized = input.replace(/^\ufeff/, '').replace(/\r\n/g, '\n');
  const malformed = () => failure('MALFORMED', 'This vCard is incomplete or has invalid fields.');
  if (BAD_TEXT.test(normalized.replace(/\n[ \t]/g, '')) || normalized.includes('\r')) return malformed();
  const lines = normalized.replace(/\n[ \t]/g, '').replace(/\n$/, '').split('\n');
  if (!/^BEGIN:VCARD$/i.test(lines[0]) || !/^END:VCARD$/i.test(lines[lines.length - 1])) return malformed();

  let version: string | undefined;
  let fullName: string | undefined;
  let name: StructuredName | undefined;
  let note: string | undefined;
  let title: string | undefined;
  const phones: string[] = [];
  const emails: string[] = [];
  const urls: string[] = [];
  for (const line of lines.slice(1, -1)) {
    const match = /^(?:[a-z0-9-]+\.)?([a-z0-9-]+)((?:;[a-z0-9-]+=(?:"[^"]*"|[^:;"]+))*)\s*:(.*)$/i.exec(line);
    if (!match) return malformed();
    const [, rawField, params, value] = match;
    const field = rawField.toUpperCase();
    if (field === 'BEGIN' || field === 'END') return malformed();
    if (field === 'VERSION') {
      if (version !== undefined || params) return malformed();
      version = value;
      if (version !== '3.0') return failure('UNSUPPORTED', 'Only vCard version 3.0 is supported.');
      continue;
    }
    if (['FN', 'N', 'TEL', 'EMAIL', 'URL', 'NOTE', 'TITLE'].includes(field) && /;(?:ENCODING|CHARSET)=/i.test(params)) {
      return failure('UNSUPPORTED', 'This vCard uses an unsupported field encoding.');
    }
    if (field === 'FN' || field === 'N' || field === 'NOTE' || field === 'TITLE') {
      const parts = readText(value, field === 'N');
      if (!parts) return malformed();
      if (field === 'FN') {
        if (fullName !== undefined) return malformed();
        fullName = parts[0];
      } else if (field === 'N') {
        if (name || parts.length > NAME_PARTS.length) return malformed();
        name = Object.fromEntries(NAME_PARTS.map((part, index) => [part, parts[index] ?? '']));
      } else if (field === 'TITLE') {
        title ??= parts[0];
      } else if (note === undefined) {
        note = parts[0];
      }
    } else if (field === 'TEL' || field === 'EMAIL' || field === 'URL') {
      if (!value.trim()) continue;
      if (!isContactValue(field, value)) {
        if (field === 'URL') {
          const link = validateExternalUrl(value);
          if (link.status === 'DANGEROUS') return link;
        }
        return malformed();
      }
      ({ TEL: phones, EMAIL: emails, URL: urls })[field].push(value);
    }
  }
  return version && fullName?.trim() && name
    ? valid({ fullName, name, phones, emails, urls, note, ...(title === undefined ? {} : { title }) })
    : malformed();
}
