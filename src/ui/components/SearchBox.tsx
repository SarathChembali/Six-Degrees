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
  /** For a <label htmlFor>. */
  inputId?: string;
}

const REMOTE_DELAY_MS = 250;

/** Searches ALL entities (design G2). Keyboard-first: type, arrows, Enter. */
export function SearchBox({ entities, searchRemote, disabled, shakeOn, onPick, inputId }: Props) {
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
        id={inputId}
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
        placeholder="Type your next lead…"
        aria-label={inputId ? undefined : 'Search for the next entity'}
        role="combobox"
        aria-expanded={showList}
        aria-controls="search-results"
        className="w-full border-0 border-b-2 border-dashed border-transparent bg-transparent py-1 font-type text-lg text-ink placeholder-ink-soft/60 outline-none transition focus:border-ink-soft/40 disabled:opacity-50 sm:text-xl"
      />
      {showList && (
        <ul
          id="search-results"
          role="listbox"
          className="index-card absolute bottom-full left-0 z-40 mb-4 max-h-80 w-full overflow-auto p-1 sm:-left-4 sm:w-[calc(100%+2rem)]"
        >
          {results.map((entity, i) => {
            const isRemote = i >= local.length;
            const style = CATEGORY_STYLE[entity.category];
            return (
              <li key={entity.id} role="option" aria-selected={i === active}>
                {isRemote && i === local.length && (
                  <div className="px-3 pt-2 pb-1 font-type text-[10px] tracking-[0.2em] text-string uppercase">Also on Wikidata</div>
                )}
                <div
                  onMouseEnter={() => setActive(i)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    choose(entity);
                  }}
                  className={`flex cursor-pointer items-baseline gap-3 px-3 py-1.5 font-type text-ink ${i === active ? 'bg-sticky/70' : ''}`}
                >
                  <span className={`h-2 w-2 shrink-0 self-center rounded-full ${isRemote ? 'bg-ink-soft/50' : style.dot}`} />
                  <span className="shrink-0">{entity.name}</span>
                  <span className="truncate text-xs text-ink-soft">{entity.description}</span>
                </div>
              </li>
            );
          })}
          {remoteState === 'loading' && remoteResults.length === 0 && (
            <li className="px-3 py-2 font-type text-xs text-ink-soft">Searching Wikidata…</li>
          )}
          {remoteState === 'error' && remoteResults.length === 0 && (
            <li className="px-3 py-2 font-type text-xs text-ink-soft">Wikidata search unavailable right now.</li>
          )}
        </ul>
      )}
    </div>
  );
}
