/** Picture rules shared by the import script and the game (pure: no network). */
import type { Category } from './types';

/** Wikidata properties that point at a Commons file, and what kind of picture each one is. */
export const IMAGE_PROPERTIES = { P18: 'photo', P154: 'logo', P41: 'flag' } as const;
export type ImageProperty = keyof typeof IMAGE_PROPERTIES;

/**
 * Which of an item's pictures to show. Clubs and companies are best recognised by their logo;
 * everything else by its main photo, then flag, then logo.
 */
export function pickImageFile(
  category: Category,
  files: Partial<Record<ImageProperty, string>>,
): { file: string; kind: 'photo' | 'logo' | 'flag' } | null {
  const order: ImageProperty[] =
    category === 'organization' || category === 'sports_team' ? ['P154', 'P18', 'P41'] : ['P18', 'P41', 'P154'];
  for (const p of order) {
    const file = files[p];
    if (file) return { file, kind: IMAGE_PROPERTIES[p] };
  }
  return null;
}

/** Commons metadata comes as HTML ("<a href=…>Jane Doe</a>"): keep the text only. */
export function cleanCredit(html: string | undefined): string {
  if (!html) return '';
  const text = html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#?\w+;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(.+) \1$/, '$1'); // "Unknown author Unknown author"
  return text.length > 100 ? `${text.slice(0, 99)}…` : text;
}

/** File name from a Wikidata image value ("http://commons.wikimedia.org/wiki/Special:FilePath/Eiffel%20Tower.jpg"). */
export function commonsFileName(value: string): string {
  return decodeURIComponent(value.split('/').pop() ?? '').replace(/_/g, ' ');
}

