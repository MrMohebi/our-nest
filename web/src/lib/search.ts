import type { Item, Kind } from '../../../shared/schema.ts';

/**
 * Folds the ways Persian text gets typed into one form: Arabic ي/ك vs Persian ی/ک,
 * half-spaces (ZWNJ), diacritics, Persian/Arabic digits, upper/lower case.
 */
export function fold(s: string): string {
  return s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[يى]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ؤ/g, 'و')
    .replace(/[ۀة]/g, 'ه')
    .replace(/[ً-ٰٟ]/g, '')
    .replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(/‌/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface Entry {
  id: string;
  kind: Kind;
  title: string;
  /** Second line under the title. */
  detail?: string;
  /** Everything searchable, already folded. */
  haystack: string;
  updatedAt: number;
}

export type Describe = (item: Item) => { title: string; detail?: string; extra?: string[] } | null;

export function buildIndex(items: Item[], describe: Describe): Entry[] {
  const out: Entry[] = [];
  for (const item of items) {
    const d = describe(item);
    if (!d) continue;
    out.push({
      id: item.id,
      kind: item.kind,
      title: d.title,
      detail: d.detail,
      haystack: fold([d.title, d.detail, ...(d.extra ?? [])].filter(Boolean).join(' ')),
      updatedAt: item.updatedAt,
    });
  }
  return out;
}

/** Every word of the query must appear somewhere; newest first. */
export function search(entries: Entry[], query: string): Entry[] {
  const words = fold(query).split(' ').filter(Boolean);
  if (!words.length) return [];
  return entries.filter((e) => words.every((w) => e.haystack.includes(w))).sort((a, b) => b.updatedAt - a.updatedAt);
}
