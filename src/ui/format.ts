import type { Category } from '../core/types';

export function formatTime(ms: number): string {
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** One accent colour per category (text, border, glow). */
export const CATEGORY_STYLE: Record<Category, { label: string; text: string; ring: string; dot: string }> = {
  person: { label: 'Person', text: 'text-sky-300', ring: 'ring-sky-400/40', dot: 'bg-sky-400' },
  place: { label: 'Place', text: 'text-emerald-300', ring: 'ring-emerald-400/40', dot: 'bg-emerald-400' },
  screen: { label: 'Film & TV', text: 'text-rose-300', ring: 'ring-rose-400/40', dot: 'bg-rose-400' },
  organization: { label: 'Organization', text: 'text-amber-300', ring: 'ring-amber-400/40', dot: 'bg-amber-400' },
  sports_team: { label: 'Sports team', text: 'text-orange-300', ring: 'ring-orange-400/40', dot: 'bg-orange-400' },
  event: { label: 'Event', text: 'text-fuchsia-300', ring: 'ring-fuchsia-400/40', dot: 'bg-fuchsia-400' },
  concept: { label: 'Space & science', text: 'text-indigo-300', ring: 'ring-indigo-400/40', dot: 'bg-indigo-400' },
  mythology: { label: 'Mythology', text: 'text-yellow-200', ring: 'ring-yellow-300/40', dot: 'bg-yellow-300' },
  creative_work: { label: 'Creative work', text: 'text-teal-300', ring: 'ring-teal-400/40', dot: 'bg-teal-400' },
  other: { label: 'Other', text: 'text-slate-300', ring: 'ring-slate-400/40', dot: 'bg-slate-400' },
};
