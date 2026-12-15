import type { Category } from '../../core/types';

/**
 * A pencil sketch for a polaroid whose picture can't be shown (none on Wikimedia, or it failed
 * to load). Drawn per category so the board still looks finished.
 */
export function Doodle({ category }: { category: Category }) {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" className="h-3/4 w-3/4">
      <g fill="none" stroke="#3a3127" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        {SKETCHES[category]}
      </g>
    </svg>
  );
}

const SKETCHES: Record<Category, React.ReactNode> = {
  person: (
    <>
      <circle cx="50" cy="36" r="16" />
      <path d="M20 92 Q22 60 50 58 Q78 60 80 92" />
    </>
  ),
  place: (
    <>
      <path d="M50 92 C30 62 24 50 24 38 A26 26 0 0 1 76 38 C76 50 70 62 50 92 Z" />
      <circle cx="50" cy="38" r="9" />
    </>
  ),
  screen: (
    <>
      <rect x="16" y="40" width="68" height="46" rx="3" />
      <path d="M16 40 L22 20 L86 30 L84 40 M34 23 L30 38 M52 26 L46 40 M70 28 L64 40" />
    </>
  ),
  organization: (
    <>
      <path d="M18 88 L18 30 L50 14 L82 30 L82 88 Z" />
      <path d="M32 88 L32 64 L46 64 L46 88 M58 42 L70 42 M58 54 L70 54 M30 42 L44 42 M30 52 L44 52" />
    </>
  ),
  sports_team: (
    <>
      <circle cx="50" cy="50" r="34" />
      <path d="M50 30 L66 42 L60 62 L40 62 L34 42 Z M50 16 L50 30 M84 46 L66 42 M70 82 L60 62 M30 82 L40 62 M16 46 L34 42" />
    </>
  ),
  event: (
    <>
      <rect x="18" y="24" width="64" height="62" rx="4" />
      <path d="M18 40 L82 40 M34 16 L34 30 M66 16 L66 30" />
      <path d="M50 50 L54 60 L65 61 L56 68 L59 78 L50 72 L41 78 L44 68 L35 61 L46 60 Z" />
    </>
  ),
  concept: (
    <>
      <circle cx="50" cy="50" r="6" />
      <ellipse cx="50" cy="50" rx="36" ry="13" />
      <ellipse cx="50" cy="50" rx="36" ry="13" transform="rotate(60 50 50)" />
      <ellipse cx="50" cy="50" rx="36" ry="13" transform="rotate(-60 50 50)" />
    </>
  ),
  mythology: (
    <>
      <path d="M20 88 L80 88 M24 80 L76 80 M28 26 L72 26 M24 18 L76 18 L50 8 Z" />
      <path d="M32 30 L32 78 M44 30 L44 78 M56 30 L56 78 M68 30 L68 78" />
    </>
  ),
  creative_work: (
    <>
      <path d="M50 26 Q34 16 14 20 L14 84 Q34 80 50 90 Q66 80 86 84 L86 20 Q66 16 50 26 Z" />
      <path d="M50 26 L50 90 M24 34 L40 36 M24 46 L40 48 M60 36 L76 34 M60 48 L76 46" />
    </>
  ),
  other: (
    <>
      <path d="M36 34 Q36 18 50 18 Q66 18 66 32 Q66 44 50 50 L50 62" />
      <circle cx="50" cy="78" r="3" />
    </>
  ),
};
