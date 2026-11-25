import { assertId } from '../db/validation';

export function routeId(value: unknown): string | null {
  if (typeof value !== 'string' || value === '.' || value === '..') return null;
  try {
    return assertId(value);
  } catch {
    return null;
  }
}
