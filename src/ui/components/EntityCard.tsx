import type { Entity } from '../../core/types';
import { CATEGORY_STYLE } from '../format';

interface Props {
  entity: Entity;
  label: string;
  highlight?: boolean;
}

export function EntityCard({ entity, label, highlight }: Props) {
  const style = CATEGORY_STYLE[entity.category];
  return (
    <div
      className={`flex-1 rounded-2xl border border-white/10 bg-white/[0.03] p-4 ring-1 sm:p-5 ${style.ring} ${
        highlight ? 'shadow-[0_0_40px_-10px] shadow-violet-500/40' : ''
      }`}
    >
      <div className="text-[11px] font-medium uppercase tracking-[0.2em] text-white/40">{label}</div>
      <div className="mt-2 text-xl font-semibold text-white sm:text-2xl">{entity.name}</div>
      <div className={`mt-1 flex items-center gap-2 text-xs ${style.text}`}>
        <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} />
        {style.label}
      </div>
      <div className="mt-2 text-sm text-white/50">{entity.description}</div>
    </div>
  );
}
