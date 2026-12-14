import { useEffect, useMemo, useRef, useState } from 'react';
import type { Entity, EntityId } from '../../core/types';
import { searchEntities } from '../../core/search';
import { CATEGORY_STYLE } from '../format';

interface Props {
  /** Curated entities: searched instantly, shown first. */
  entities: readonly Entity[];
  /** Optional remote search (Wikidata), shown below curated results after a short pause. */
  searchRemote?: (query: string) => Promise<Entity[]>;
  disabled?: boolean;
  /** A new object here (e.g. the latest failed guess) shakes the input. */
  shakeOn?: object | null;
  onPick: (entity: Entity) => void;
}

const REMOTE_DELAY_MS = 250;

/** Searches ALL entities (design G2). Keyboard-first: type, arrows, Enter. */
export function SearchBox({ entities, searchRemote, disabled, shakeOn, onPick }: Props) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [remote, setRemote] = useState<{ query: string; results: Entity[] }>({ query: '', results: [] });
  const [remoteState, setRemoteState] = useState<'idle' | 'loading' | 'error'>('idle');
  const inputRef = useRef<HTMLInputElement>(null);

  const local = useMemo(() => searchEntities(entities, query, 6), [entities, query]);
  const remoteResults = useMemo(() => {
    if (remote.query !== query.trim()) return [];
    const shown = new Set<EntityId>(local.map((e) => e.id));
    const curated = new Map(entities.map((e) => [e.id, e]));
    // A remote hit that is a curated entity is already covered (or will match locally).
    return remote.results.filter((e) => !shown.has(e.id) && !curated.has(e.id));
  }, [remote, query, local, entities]);
  const results = [...local, ...remoteResults];

  useEffect(() => {
    const q = query.trim();
    if (!searchRemote || q.length < 2) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      setRemoteState('loading');
      searchRemote(q).then(
        (found) => {
          if (cancelled) return;
          setRemote({ query: q, results: found });
          setRemoteState('idle');
        },
        () => !cancelled && setRemoteState('error'),
      );
    }, REMOTE_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, searchRemote]);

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
    onPick(entity);
    setQuery('');
    setActive(0);
    inputRef.current?.focus();
  };

  const showList = query.trim().length > 0 && (results.length > 0 || remoteState !== 'idle');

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
        aria-expanded={showList}
        aria-controls="search-results"
        className="w-full rounded-xl border border-white/10 bg-white/[0.05] px-4 py-3 text-base text-white placeholder-white/30 outline-none transition focus:border-violet-400/60 focus:bg-white/[0.07] disabled:opacity-50"
      />
      {showList && (
        <ul
          id="search-results"
          role="listbox"
          className="absolute z-10 mt-2 max-h-96 w-full overflow-auto rounded-xl border border-white/10 bg-[#141823] p-1 shadow-2xl"
        >
          {results.map((entity, i) => {
            const isRemote = i >= local.length;
            const style = CATEGORY_STYLE[entity.category];
            return (
              <li key={entity.id} role="option" aria-selected={i === active}>
                {isRemote && i === local.length && (
                  <div className="px-3 pb-1 pt-2 text-[10px] uppercase tracking-widest text-white/30">From Wikidata</div>
                )}
                <div
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    choose(entity);
                  }}
                  className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 ${i === active ? 'bg-white/10' : ''}`}
                >
                  <span className={`h-2 w-2 shrink-0 rounded-full ${isRemote ? 'bg-white/30' : style.dot}`} />
                  <span className="shrink-0 text-white">{entity.name}</span>
                  <span className="truncate text-xs text-white/40">{entity.description}</span>
                </div>
              </li>
            );
          })}
          {remoteState === 'loading' && remoteResults.length === 0 && (
            <li className="px-3 py-2 text-xs text-white/30">Searching Wikidata…</li>
          )}
          {remoteState === 'error' && remoteResults.length === 0 && (
            <li className="px-3 py-2 text-xs text-white/30">Wikidata search unavailable right now.</li>
          )}
        </ul>
      )}
    </div>
  );
}
