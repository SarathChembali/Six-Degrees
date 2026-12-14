import { AnimatePresence, motion } from 'motion/react';
import type { EntityDirectory } from '../../core/directory';
import type { Edge, EntityId } from '../../core/types';
import { CATEGORY_STYLE } from '../format';

interface Props {
  directory: EntityDirectory;
  path: readonly EntityId[];
  edges: readonly Edge[];
  /** Show the "?" placeholder after the last node. */
  open?: boolean;
  pending?: EntityId | null;
  showExplanations?: boolean;
}

/** The chain so far: nodes joined by glowing links, each link labelled with why it's valid. */
export function PathChain({ directory, path, edges, open = false, pending, showExplanations = true }: Props) {
  return (
    <ol className="flex flex-col items-stretch">
      <AnimatePresence initial={false}>
        {path.map((id, i) => {
          const entity = directory.get(id);
          const style = CATEGORY_STYLE[entity?.category ?? 'other'];
          const edge = edges[i - 1];
          return (
            <motion.li
              key={id}
              layout
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.15 } }}
              transition={{ type: 'spring', stiffness: 380, damping: 28 }}
              className="flex flex-col items-center"
            >
              {edge && <Link edge={edge} showExplanation={showExplanations} />}
              <motion.div
                initial={{ scale: 0.85 }}
                animate={{ scale: 1 }}
                transition={{ type: 'spring', stiffness: 500, damping: 18, delay: edge ? 0.18 : 0 }}
                className={`flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-sm text-white ring-1 ${style.ring}`}
              >
                <span className={`h-2 w-2 rounded-full ${style.dot}`} />
                {entity?.name ?? id}
              </motion.div>
            </motion.li>
          );
        })}
      </AnimatePresence>
      {pending && (
        <li className="flex flex-col items-center">
          <motion.div
            initial={{ scaleY: 0 }}
            animate={{ scaleY: 1 }}
            className="h-8 w-px origin-top animate-pulse bg-gradient-to-b from-violet-400 to-transparent"
          />
          <div className="rounded-full border border-dashed border-violet-300/40 px-4 py-2 text-sm text-white/70">
            Checking {directory.name(pending)}…
          </div>
        </li>
      )}
      {open && !pending && (
        <li className="flex flex-col items-center">
          <div className="h-8 w-px bg-gradient-to-b from-white/20 to-transparent" />
          <div className="rounded-full border border-dashed border-white/15 px-4 py-2 text-sm text-white/30">?</div>
        </li>
      )}
    </ol>
  );
}

function Link({ edge, showExplanation }: { edge: Edge; showExplanation: boolean }) {
  const line = 'h-4 w-px origin-top bg-violet-400 shadow-[0_0_10px_2px] shadow-violet-500/60';
  return (
    <div className="flex flex-col items-center py-1">
      <motion.div className={line} initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ duration: 0.12 }} />
      {showExplanation && (
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.1, duration: 0.3 }}
          className="my-1 max-w-md text-center text-xs leading-relaxed text-white/55"
        >
          {edge.explanation}
          {edge.source === 'wikidata' && (
            <a
              href={edge.reference}
              target="_blank"
              rel="noreferrer"
              className="ml-1 whitespace-nowrap text-violet-300/80 underline-offset-2 hover:underline"
            >
              · via Wikidata
            </a>
          )}
        </motion.p>
      )}
      <motion.div
        className={line}
        initial={{ scaleY: 0 }}
        animate={{ scaleY: 1 }}
        transition={{ delay: 0.12, duration: 0.12 }}
      />
    </div>
  );
}
