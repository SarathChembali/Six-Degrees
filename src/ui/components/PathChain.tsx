import type { Graph } from '../../core/graph';
import type { Edge, EntityId } from '../../core/types';
import { CATEGORY_STYLE } from '../format';

interface Props {
  graph: Graph;
  path: readonly EntityId[];
  edges: readonly Edge[];
  endId: EntityId;
  pending?: EntityId | null;
  showExplanations?: boolean;
}

/** The chain so far, drawn as nodes joined by glowing links, each link labelled with why it's valid. */
export function PathChain({ graph, path, edges, endId, pending, showExplanations = true }: Props) {
  const reached = path[path.length - 1] === endId;
  return (
    <ol className="flex flex-col items-stretch">
      {path.map((id, i) => {
        const entity = graph.getEntity(id);
        const style = entity ? CATEGORY_STYLE[entity.category] : CATEGORY_STYLE.other;
        const edge = edges[i - 1];
        return (
          <li key={id} className="flex flex-col items-center">
            {edge && <Link edge={edge} showExplanation={showExplanations} />}
            <div
              className={`animate-pop flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-sm text-white ring-1 ${style.ring}`}
            >
              <span className={`h-2 w-2 rounded-full ${style.dot}`} />
              {entity?.name ?? id}
            </div>
          </li>
        );
      })}
      {pending && (
        <li className="flex flex-col items-center opacity-60">
          <div className="h-8 w-px animate-pulse bg-gradient-to-b from-violet-400 to-transparent" />
          <div className="rounded-full border border-dashed border-white/20 px-4 py-2 text-sm text-white/70">
            {graph.getEntity(pending)?.name ?? pending}…
          </div>
        </li>
      )}
      {!reached && !pending && (
        <li className="flex flex-col items-center">
          <div className="h-8 w-px bg-gradient-to-b from-white/20 to-transparent" />
          <div className="rounded-full border border-dashed border-white/15 px-4 py-2 text-sm text-white/30">?</div>
        </li>
      )}
    </ol>
  );
}

function Link({ edge, showExplanation }: { edge: Edge; showExplanation: boolean }) {
  return (
    <div className="flex flex-col items-center py-1">
      <div className="h-4 w-px bg-violet-400 shadow-[0_0_10px_2px] shadow-violet-500/60" />
      {showExplanation && (
        <p className="animate-fade my-1 max-w-md text-center text-xs leading-relaxed text-white/55">
          {edge.explanation}
          {edge.source === 'wikidata' && <span className="ml-1 text-violet-300/80">· via Wikidata</span>}
        </p>
      )}
      <div className="h-4 w-px bg-violet-400 shadow-[0_0_10px_2px] shadow-violet-500/60" />
    </div>
  );
}
