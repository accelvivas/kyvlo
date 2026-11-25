import { CONTROL, failure, inspectPayload, valid, type ProtocolResult } from './protocolResult';
import { looksLikeLink, validateExternalUrl, type LinkDestination } from './urlSecurity';
import { parseVCard, type VCard } from './vcard';
import { parseWifiQr, type WifiNetwork } from './wifiQr';
import { isStructuredPaymentQr } from './scanDestination';

export type QrContent =
  | { kind: 'VCARD'; contact: VCard }
  | { kind: 'WIFI'; network: WifiNetwork }
  | { kind: 'URL'; destination: LinkDestination; requiresConfirmation: true }
  | { kind: 'PAYMENT'; payload: string }
  | { kind: 'TEXT'; text: string };

export function classifyQr(input: string): ProtocolResult<QrContent> {
  const problem = inspectPayload(input);
  if (problem) return problem;
  const prefix = input.trimStart();
  if (prefix.startsWith('000201')) {
    const payload = input.trim();
    return isStructuredPaymentQr(payload) ? valid({ kind: 'PAYMENT', payload })
      : failure('UNSUPPORTED', 'This structured QR has an invalid or unsupported payment format.');
  }
  if (/^BEGIN[ \t]*:[ \t]*VCARD\b/i.test(prefix)) {
    const result = parseVCard(input);
    return result.status === 'VALID' ? valid({ kind: 'VCARD', contact: result.value }) : result;
  }
  if (/^WIFI[ \t]*:/i.test(prefix)) {
    const result = parseWifiQr(input);
    return result.status === 'VALID' ? valid({ kind: 'WIFI', network: result.value }) : result;
  }
  if (looksLikeLink(input)) {
    const result = validateExternalUrl(input);
    return result.status === 'VALID'
      ? valid({ kind: 'URL', destination: result.value, requiresConfirmation: true })
      : result;
  }
  if (CONTROL.test(input.replace(/[\r\n\t]/g, ''))) {
    return failure('MALFORMED', 'This text contains invalid control characters.');
  }
  return valid({ kind: 'TEXT', text: input });
}
