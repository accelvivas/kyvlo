export function contactSearchText(value: string): string {
  return value.normalize('NFKC').toLowerCase();
}

export function containsWifiSecret(value: string): boolean {
  return /WIFI[ \t]*:[\s\S]*;[ \t]*P:/i.test(value);
}

export function contactSearchKey(name: string, tag: string, note: string | null, socials: string | null): string {
  let handles: string[] = [];
  if (socials) {
    try {
      const value: unknown = JSON.parse(socials);
      if (Array.isArray(value)) {
        handles = value.flatMap((item) => typeof item?.value === 'string' ? [item.value] : []);
      }
    } catch {
      // A damaged legacy social list should not hide the contact from search.
    }
  }
  return contactSearchText([name, tag, note, ...handles].join('\n'));
}
