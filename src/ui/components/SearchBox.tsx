import { useEffect, useMemo, useRef, useState } from 'react';
import type { Entity, EntityId } from '../../core/types';
import { searchEntities } from '../../core/search';
import { CATEGORY_STYLE } from '../format';

interface Props {
  entities: readonly Entity[];
  disabled?: boolean;
  /** A new object here (e.g. the latest failed guess) shakes the input. */
  shakeOn?: object | null;
  onPick: (id: EntityId) => void;
}

/** Searches ALL entities (design G2). Keyboard-first: type, arrows, Enter. */
export function SearchBox({ entities, disabled, shakeOn, onPick }: Props) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const results = useMemo(() => searchEntities(entities, query), [entities, query]);

  useEffect(() => {
    if (!shakeOn) return;
    inputRef.current?.animate(
      [0, -8, 8, -6, 6, 0].map((x) => ({ transform: `translateX(${x}px)` })),
      { duration: 350, easing: 'ease-out' },
    );
  }, [shakeOn]);

  useEffect(() => {
    if (!disabled) inputRef.current?.focus();
  }, [disabled]);

  const choose = (entity: Entity | undefined) => {
    if (!entity || disabled) return;
    onPick(entity.id);
    setQuery('');
    setActive(0);
    inputRef.current?.focus();
  };

  return (
    <div className="relative w-full">
      <input
        ref={inputRef}
        autoFocus
        disabled={disabled}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, results.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === 'Enter') {
            choose(results[active]);
          } else if (e.key === 'Escape') {
            setQuery('');
          }
        }}
        placeholder="Type the next connection…"
        aria-label="Search for the next entity"
        role="combobox"
        aria-expanded={results.length > 0}
        aria-controls="search-results"
        className={`w-full rounded-xl border border-white/10 bg-white/[0.05] px-4 py-3 text-base text-white placeholder-white/30 outline-none transition focus:border-violet-400/60 focus:bg-white/[0.07] disabled:opacity-50`}
      />
      {results.length > 0 && (
        <ul
          id="search-results"
          role="listbox"
          className="absolute z-10 mt-2 max-h-80 w-full overflow-auto rounded-xl border border-white/10 bg-[#141823] p-1 shadow-2xl"
        >
          {results.map((entity, i) => {
            const style = CATEGORY_STYLE[entity.category];
            return (
              <li
                key={entity.id}
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(entity);
                }}
                className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 ${
                  i === active ? 'bg-white/10' : ''
                }`}
              >
                <span className={`h-2 w-2 shrink-0 rounded-full ${style.dot}`} />
                <span className="text-white">{entity.name}</span>
                <span className="truncate text-xs text-white/40">{entity.description}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
