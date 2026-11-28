import type { QrCategory, VaultQr } from '../types/models';
import { partitionVaultRows } from './vaultPolicy';

export type VaultSummary = Pick<VaultQr, 'id' | 'title' | 'category' | 'isPinned' | 'isSensitive' | 'renderType' | 'paymentBrand'>;

export function vaultSummary({ id, title, category, isPinned, isSensitive, renderType, paymentBrand }: VaultQr): VaultSummary {
  return { id, title, category, isPinned, isSensitive, renderType, ...(paymentBrand ? { paymentBrand } : {}) };
}

export function selectVaultCollection(rows: readonly VaultSummary[], category: QrCategory | 'all', query: string) {
  const term = query.trim().normalize('NFKC').toLowerCase();
  const visible = rows.filter((item) => (category === 'all' || item.category === category) &&
    (!term || item.title.normalize('NFKC').toLowerCase().includes(term)));
  return partitionVaultRows(visible, 'all');
}
