import { URL } from 'whatwg-url-minimum';

import { CONTROL, failure, inspectPayload, valid, type ProtocolResult } from './protocolResult';

export type LinkDestination =
  | { scheme: 'http' | 'https'; href: string; preview: string; hostname: string; risk: 'unencrypted' | 'idn' | 'standard'; idn: boolean }
  | { scheme: 'mailto' | 'tel'; href: string; preview: string; recipient: string; risk: 'external_app' };

const SCHEME = /^([a-z][a-z0-9+.-]*):/i;
const BLOCKED = new Set(['javascript', 'file', 'data', 'intent', 'vbscript', 'blob', 'content']);
const INVISIBLE = /[\u00ad\u061c\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/;
const OBFUSCATION = /[\s\u0000-\u001f\u007f-\u009f\u00ad\u061c\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g;
const BAD_CHAR = (value: string) => CONTROL.test(value) || INVISIBLE.test(value) || value.includes('\\');
const URL_BYTE_LIMIT = 2048;

function decodedLayers(input: string): string[] {
  const layers = [input];
  for (let index = 0; index < 4 && /%[a-f0-9]{2}/i.test(layers[index]); index++) {
    // A decoded literal percent is allowed. Decode only complete escapes on later passes.
    layers.push(decodeURIComponent(layers[index].replace(/%(?![a-f0-9]{2})/gi, '%25')));
  }
  return layers;
}

export function looksLikeLink(input: string): boolean {
  const prefix = input.trimStart().slice(0, 256);
  const compact = prefix.replace(OBFUSCATION, '');
  const scheme = SCHEME.exec(compact)?.[1].toLowerCase();
  if (SCHEME.test(prefix) || (scheme && (BLOCKED.has(scheme) || /^(?:https?|mailto|tel)$/.test(scheme))) ||
      /^(?:https?|mailto|tel)[/\\]/i.test(compact) || compact.startsWith('//')) return true;
  try {
    return decodedLayers(prefix).slice(1).some((value) => SCHEME.test(value.replace(/\s/g, '')) || value.startsWith('//'));
  } catch {
    return /^(?:%[a-f0-9]{2}|https?%|javascript%)/i.test(compact);
  }
}

export function validateExternalUrl(input: string): ProtocolResult<LinkDestination> {
  const problem = inspectPayload(input, URL_BYTE_LIMIT);
  if (problem) return problem;
  if (BAD_CHAR(input)) return failure('DANGEROUS', 'This link contains unsafe characters.');
  const raw = input.trim();
  const scheme = SCHEME.exec(raw)?.[1].toLowerCase();
  const apparentScheme = SCHEME.exec(raw.replace(OBFUSCATION, ''))?.[1].toLowerCase();
  if (apparentScheme && BLOCKED.has(apparentScheme)) return failure('DANGEROUS', 'This link scheme cannot be opened.');
  if (/%(?![a-f0-9]{2})/i.test(raw)) return failure('MALFORMED', 'This link has invalid percent encoding.');
  let layers: string[];
  try {
    layers = decodedLayers(raw);
  } catch {
    return failure('MALFORMED', 'This link has invalid percent encoding.');
  }
  if (layers.some(BAD_CHAR) || (layers.length === 5 && /%[a-f0-9]{2}/i.test(layers[4]))) {
    return failure('DANGEROUS', 'This link contains unsafe encoded characters.');
  }
  if (!scheme) {
    return layers.slice(1).some((value) => SCHEME.test(value.trimStart().replace(/\s/g, '')))
      ? failure('DANGEROUS', 'Encoded link schemes cannot be opened.')
      : failure('MALFORMED', 'Enter an absolute link with a supported scheme.');
  }
  if (/\s/.test(raw)) return failure('MALFORMED', 'This link contains unescaped whitespace.');

  if (scheme === 'https' || scheme === 'http') return webDestination(raw, scheme);
  const recipient = layers[1]?.slice(scheme.length + 1) ?? raw.slice(scheme.length + 1);
  if (scheme === 'mailto') {
    if (!/^[a-z0-9_+.-]+@[a-z0-9.-]+\.[a-z0-9-]+$/i.test(recipient) ||
        /(?:^\.|\.\.|\.@|@\.|-\.)/.test(recipient)) {
      return failure('MALFORMED', 'Use one email address without headers or extra recipients.');
    }
    const [local, domain] = recipient.split('@');
    const host = webDestination('https://' + domain, 'https');
    if (host.status !== 'VALID') return failure('MALFORMED', 'The email domain is invalid.');
    const address = local + '@' + domain.toLowerCase();
    return valid({ scheme, href: 'mailto:' + address, preview: address, recipient: address, risk: 'external_app' });
  }
  if (scheme === 'tel') {
    const number = recipient.replace(/[-.()]/g, '');
    if (!/^\+?[0-9().-]+$/.test(recipient) || !/^\+?\d{3,15}$/.test(number)) {
      return failure('MALFORMED', 'Use a phone number without dialing commands or extensions.');
    }
    return valid({ scheme, href: 'tel:' + number, preview: number, recipient: number, risk: 'external_app' });
  }
  return failure('UNSUPPORTED', 'Only HTTPS, HTTP, email, and telephone links can be opened.');
}

function webDestination(raw: string, scheme: 'http' | 'https'): ProtocolResult<LinkDestination> {
  const authority = /^https?:\/\/([^/?#]+)/i.exec(raw)?.[1];
  if (!authority) return failure('MALFORMED', 'This link needs a hostname after //.');
  if (/[@%]/.test(authority)) return failure('DANGEROUS', 'Credentials and escaped hostnames are blocked.');
  if (!/^(?:\[[a-f0-9:.]+\]|[^:[\]]+)(?::\d{1,5})?$/i.test(authority)) {
    return failure('MALFORMED', 'The link authority is invalid.');
  }
  try {
    const url = new URL(raw);
    const hostname = url.hostname;
    const labels = hostname.replace(/\.$/, '').split('.');
    if (!hostname.startsWith('[') &&
        (hostname.length > 254 || labels.some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)))) {
      return failure('MALFORMED', 'The link hostname is invalid.');
    }
    if (/^\d+(?:\.\d+){3}$/.test(hostname) && authority.split(':')[0] !== hostname) {
      return failure('DANGEROUS', 'Ambiguous numeric hostnames cannot be opened.');
    }
    const idn = labels.some((label) => label.startsWith('xn--'));
    if (url.href.length > URL_BYTE_LIMIT) return failure('OVER_LIMIT', 'The normalized link is too long.');
    return valid({ scheme, href: url.href, hostname, preview: url.host, idn,
      risk: scheme === 'http' ? 'unencrypted' : idn ? 'idn' : 'standard' });
  } catch {
    return failure('MALFORMED', 'This web address is invalid.');
  }
}
