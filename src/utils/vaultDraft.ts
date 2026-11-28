import type { CreateVaultQrInput, QrCategory } from '../types/models';
import { CONTROL, failure, inspectPayload, valid, type ProtocolResult } from './protocolResult';
import { canPreserveVaultImage, needsVaultProtection, VAULT_QR_BYTES } from './vaultPolicy';
import { serializeWifiQr, type WifiInput } from './wifiQr';
import { scannedQrPayload } from './scannedQrPayload';

export type GalleryChoice = { kind: 'one' | 'none'; uri?: string; payload?: string };
export type VaultDraft = {
  category: QrCategory;
  title: string;
  protected: boolean;
  content:
    | { kind: 'wifi'; network: WifiInput }
    | { kind: 'text'; payload: string }
    | { kind: 'gallery'; choice: GalleryChoice | null; mode: 'image' | 'vector'; publicConfirmed: boolean };
};

export function decodedGalleryQr(results: unknown) {
  if (!Array.isArray(results)) throw new TypeError('Invalid QR scan response.');
  const matches: string[] = [];
  for (const result of results) {
    if (typeof result?.type !== 'string' || result.type.toLowerCase() !== 'qr') continue;
    const payload = scannedQrPayload(result);
    if (payload.trim()) matches.push(payload);
  }
  if (matches.length > 1) return { kind: 'multiple' } as const;
  return matches.length === 1 ? { kind: 'one', payload: matches[0] } as const : { kind: 'none' } as const;
}

export function canAttemptVaultDraft(content: VaultDraft['content']) {
  return content.kind !== 'gallery' || (content.choice?.kind === 'one' && Boolean(content.choice.payload));
}

export function prepareVaultDraft(draft: VaultDraft): ProtocolResult<CreateVaultQrInput> {
  const title = draft.title.trim();
  if (!title) return failure('EMPTY', 'Enter a title.', 'title');
  if (draft.title.length > 128 || CONTROL.test(draft.title)) {
    return failure('MALFORMED', 'Use up to 128 characters without line breaks.', 'title');
  }
  const category = draft.content.kind === 'wifi' ? 'wifi' : draft.category;
  const metadata = { title, category };

  if (draft.content.kind === 'wifi') {
    const built = serializeWifiQr(draft.content.network);
    if (built.status !== 'VALID') return built;
    return valid({ ...metadata, renderType: 'vector', payload: built.value,
      isSensitive: draft.protected || needsVaultProtection(built.value, category) });
  }

  const content = draft.content;
  if (content.kind === 'gallery' && content.mode === 'image') {
    const choice = content.choice;
    if (!choice?.uri) return failure('EMPTY', 'Choose an image first.', 'image');
    if (draft.protected || !canPreserveVaultImage(category, choice.payload)) {
      return failure('DANGEROUS', 'Store as a protected vector if decoded, or do not save.', 'image');
    }
    if (!content.publicConfirmed) return failure('EMPTY', 'Confirm that the entire image is public.', 'image');
    return valid({ ...metadata, renderType: 'image', sourceUri: choice.uri,
      decodedPayload: choice.payload, publicConfirmed: true });
  }

  const payload = content.kind === 'text' ? content.payload : content.choice?.payload;
  if (!payload) return failure('EMPTY', content.kind === 'text' ? 'Enter text or a link.' : 'Choose an image with a readable QR.', 'payload');
  const problem = inspectPayload(payload, VAULT_QR_BYTES);
  if (problem) return { ...problem, field: 'payload',
    message: problem.status === 'OVER_LIMIT' ? 'This QR is too dense. Use shorter content.' : problem.message };
  return valid({ ...metadata, renderType: 'vector', payload,
    isSensitive: draft.protected || needsVaultProtection(payload, category) });
}
