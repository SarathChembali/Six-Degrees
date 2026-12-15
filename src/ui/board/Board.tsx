import { AnimatePresence, motion } from 'motion/react';
import { Fragment, useLayoutEffect, useRef, useState } from 'react';
import type { EntityDirectory } from '../../core/directory';
import type { Edge, EntityId } from '../../core/types';
import { Polaroid, type PolaroidSize } from './Polaroid';
import { tilt } from './tilt';

interface Props {
  directory: EntityDirectory;
  path: readonly EntityId[];
  edges: readonly Edge[];
  /** A guess being checked: shown as a polaroid stamped CHECKING…, on a loose string. */
  pending?: EntityId | null;
  /** Show the empty "next lead" spot after the last polaroid. */
  open?: boolean;
  size?: PolaroidSize;
  /** Distinguishes pins when two boards are on screen. */
  id?: string;
}

interface Point {
  x: number;
  y: number;
}

/**
 * The chain as an evidence board: polaroids in reading order, an index card for each link
 * saying why it holds, and red string tied pin to pin. The polaroids wrap like text, so the same
 * board works on a phone and a desktop; the string is drawn over them from the pins' positions.
 */
export function Board({ directory, path, edges, pending, open = false, size = 'md', id = 'board' }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [pins, setPins] = useState<Point[]>([]);
  const [box, setBox] = useState({ w: 0, h: 0 });

  // Re-measure the pins whenever the board's layout changes (new polaroid, wrap, pictures loading).
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const origin = el.getBoundingClientRect();
      const found = [...el.querySelectorAll<HTMLElement>(`[data-pin^="${id}-"]`)]
        .map((pin) => ({ order: Number(pin.dataset.pin!.split('-').pop()), r: pin.getBoundingClientRect() }))
        .sort((a, b) => a.order - b.order)
        .map(({ r }) => ({ x: r.left + r.width / 2 - origin.left, y: r.top + r.height / 2 - origin.top }));
      setPins(found);
      setBox({ w: origin.width, h: origin.height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    for (const child of el.children) observer.observe(child);
    // Polaroids settle into their tilt over ~0.5 s: measure again once they have.
    const settle = setTimeout(measure, 600);
    return () => {
      observer.disconnect();
      clearTimeout(settle);
    };
  }, [id, path.length, pending, open]);

  const solid = path.length - 1; // strings between confirmed polaroids
  const tail = pending || open ? 1 : 0;

  return (
    <div ref={ref} className="relative">
      <ol className="relative flex flex-wrap items-center justify-center gap-x-5 gap-y-10 py-4 sm:gap-x-8">
        <AnimatePresence initial={false}>
          {path.map((entityId, i) => {
            const entity = directory.get(entityId);
            const edge = edges[i - 1];
            return (
              <Fragment key={entityId}>
                {edge && (
                  <motion.li
                    initial={{ opacity: 0, scale: 0.8 }}
                    animate={{ opacity: 1, scale: 1, rotate: tilt(edge.id, 3) }}
                    exit={{ opacity: 0, scale: 0.8, transition: { duration: 0.15 } }}
                    transition={{ delay: 0.25 }}
                    className="index-card relative z-20 w-40 px-3 pt-6 pb-2 font-type text-[12px] leading-[22px] text-ink sm:w-52 sm:text-[13px]"
                  >
                    <span className="absolute top-1.5 left-3 text-[10px] tracking-[0.2em] text-string">LINK {i}</span>
                    {edge.explanation}
                    {edge.source === 'wikidata' && (
                      <a
                        href={edge.reference}
                        target="_blank"
                        rel="noreferrer"
                        className="ml-1 whitespace-nowrap text-string underline-offset-2 hover:underline"
                      >
                        (Wikidata)
                      </a>
                    )}
                  </motion.li>
                )}
                {entity && (
                  <motion.li exit={{ opacity: 0, y: 20, transition: { duration: 0.15 } }} className="z-10 list-none">
                    <Polaroid
                      entity={entity}
                      size={size}
                      pinId={`${id}-${i}`}
                      label={i === 0 ? 'Starting point' : undefined}
                    />
                  </motion.li>
                )}
              </Fragment>
            );
          })}
          {pending && directory.get(pending) && (
            <li key={`pending-${pending}`} className="z-10 list-none">
              <Polaroid entity={directory.get(pending)!} size={size} pinId={`${id}-${path.length}`} stamp="checking" faded />
            </li>
          )}
          {open && !pending && (
            <motion.li
              key="next"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, rotate: -3 }}
              className="z-10 flex aspect-[4/5] w-28 list-none flex-col items-center justify-center gap-1 border-2 border-dashed border-cork-dark bg-[#fbf8f1]/25 sm:w-36"
            >
              <span data-pin={`${id}-${path.length}`} aria-hidden="true" className="h-0 w-0" />
              <span className="font-hand text-5xl text-cork-dark">?</span>
              <span className="font-type text-[11px] tracking-[0.2em] text-[#3d2716]">NEXT LEAD</span>
            </motion.li>
          )}
        </AnimatePresence>
      </ol>

      {/* Red string: behind the polaroids and cards, so it shows on the cork between them and
          disappears under each photo to its pin. */}
      <svg
        aria-hidden="true"
        width={box.w}
        height={box.h}
        className="pointer-events-none absolute inset-0 z-[5] overflow-visible"
      >
        {pins.slice(1, 1 + solid + tail).map((to, k) => {
          const from = pins[k]!;
          const loose = k >= solid;
          const sag = Math.min(60, 18 + Math.hypot(to.x - from.x, to.y - from.y) * 0.12);
          const d = `M ${from.x} ${from.y} Q ${(from.x + to.x) / 2} ${Math.max(from.y, to.y) + sag} ${to.x} ${to.y}`;
          return (
            <motion.path
              key={`${k}-${loose}`}
              d={d}
              fill="none"
              stroke={loose ? '#7a1f14' : '#b3261e'}
              strokeWidth={loose ? 2.5 : 3.5}
              strokeLinecap="round"
              strokeDasharray={loose ? '2 8' : undefined}
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.45, ease: 'easeOut' }}
              style={{ filter: 'drop-shadow(0 2px 1.5px rgba(0,0,0,0.35))' }}
            />
          );
        })}
      </svg>
    </div>
  );
}
