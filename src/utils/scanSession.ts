import { validateExternalUrl, type LinkDestination } from './urlSecurity';
import { needsVaultProtection } from './vaultPolicy';

export type ScanPhase = 'camera' | 'gallery' | 'review' | 'paused';
type Snapshot = { phase: ScanPhase; ticket: number };

export function createScanSession() {
  let state: Snapshot = { phase: 'camera', ticket: 0 };
  let galleryReturn: 'camera' | 'paused' = 'camera';
  const advance = (phase: ScanPhase) => {
    state = { phase, ticket: state.ticket + 1 };
    return state;
  };
  return {
    current: () => state,
    capture(ticket: number, foreground: boolean) {
      return foreground && state.phase === 'camera' && state.ticket === ticket ? advance('review') : null;
    },
    beginGallery() {
      if (state.phase !== 'camera' && state.phase !== 'paused') return null;
      galleryReturn = state.phase;
      return advance('gallery');
    },
    finishGallery(ticket: number, hasResult: boolean) {
      return state.phase === 'gallery' && state.ticket === ticket
        ? advance(hasResult ? 'review' : galleryReturn) : null;
    },
    interrupt(keepPicker = false) {
      if (keepPicker && state.phase === 'gallery') return state;
      return advance(state.phase === 'camera' ? 'camera' : 'paused');
    },
    scanAgain: () => advance('camera'),
    isReview: (ticket: number) => state.phase === 'review' && state.ticket === ticket,
  };
}

export function canMountScanner(input: { foreground: boolean; granted: boolean; available: boolean; phase: ScanPhase }) {
  return input.foreground && input.granted && input.available && input.phase === 'camera';
}

export function scanDisplayText(value: string) {
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '');
}

export function scanLinkReview(destination: LinkDestination) {
  const href = destination.href;
  const separator = href.search(/[?#]/);
  return {
    address: separator < 0 ? href : href.slice(0, separator),
    hasHiddenParameters: separator >= 0,
    clipboardAllowed: !needsVaultProtection(href, 'other'),
  };
}

export async function openConfirmedScanLink(
  destination: LinkDestination,
  confirmed: boolean,
  stillCurrent: () => boolean,
  open: (href: string) => Promise<unknown>,
): Promise<'opened' | 'blocked' | 'failed'> {
  const result = validateExternalUrl(destination.href);
  if (!confirmed || !stillCurrent() || result.status !== 'VALID' ||
      result.value.href !== destination.href || result.value.scheme !== destination.scheme ||
      result.value.preview !== destination.preview) return 'blocked';
  try {
    await open(result.value.href);
    return 'opened';
  } catch {
    return 'failed';
  }
}
