import { useState, useSyncExternalStore } from 'react';
import { formatDiagnosis, type CheckLog, type CheckLogEntry } from '../../services/checkLog';

const RESULT_STYLE: Record<CheckLogEntry['result'], { label: string; className: string }> = {
  linked: { label: 'Linked', className: 'border-ink text-ink' },
  no_link: { label: 'No link', className: 'border-string text-string' },
  too_broad: { label: 'Too broad', className: 'border-ink-soft text-ink-soft' },
  unavailable: { label: "Couldn't check", className: 'border-[#9a6a00] text-[#9a6a00]' },
};

const seconds = (ms: number) => `${(ms / 1000).toFixed(2)} s`;

/** A testing aid: every link check this session, newest first. See services/checkLog.ts. */
export function CheckLogPanel({ log, onClose }: { log: CheckLog; onClose: () => void }) {
  const entries = useSyncExternalStore(log.subscribe, log.getEntries);
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    await navigator.clipboard.writeText(log.toText());
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <aside
      aria-label="Check log"
      className="paper fixed top-4 right-4 bottom-4 z-[60] flex w-[min(34rem,calc(100vw-2rem))] flex-col bg-manila font-type text-ink"
    >
      <div className="flex items-center gap-2 border-b border-ink/20 px-4 py-3">
        <h2 className="flex-1 text-sm tracking-[0.25em] uppercase">Check log</h2>
        <button onClick={copy} className="border border-ink/40 px-2 py-1 text-xs uppercase hover:bg-paper">
          {copied ? 'Copied' : 'Copy'}
        </button>
        <button onClick={() => log.clear()} className="border border-ink/40 px-2 py-1 text-xs uppercase hover:bg-paper">
          Clear
        </button>
        <button onClick={onClose} aria-label="Close the check log" className="border border-ink/40 px-2 py-1 text-xs uppercase hover:bg-paper">
          ✕
        </button>
      </div>
      <ol className="flex-1 space-y-3 overflow-y-auto p-3 text-xs leading-5">
        {entries.length === 0 && <li className="text-ink-soft">No checks yet. Pin a lead and it shows up here.</li>}
        {entries.map((e) => (
          <Entry key={e.n} entry={e} />
        ))}
      </ol>
    </aside>
  );
}

function Entry({ entry: e }: { entry: CheckLogEntry }) {
  const style = RESULT_STYLE[e.result];
  return (
    <li className="bg-paper p-3 shadow-sm">
      <div className="flex items-baseline gap-2">
        <span className="text-ink-soft">#{e.n}</span>
        <span className="flex-1 font-bold">
          {e.fromName} → {e.toName}
        </span>
        <span className={`border px-1 text-[10px] tracking-wider uppercase ${style.className}`}>{style.label}</span>
      </div>
      <div className="text-ink-soft">
        {new Date(e.at).toLocaleTimeString()} · {seconds(e.ms)} · {e.from} → {e.to}
      </div>
      {e.explanation && <p className="mt-1">“{e.explanation}”</p>}
      <ul className="mt-1 space-y-1">
        {e.trace.map((t, i) => (
          <li key={i}>
            <span className="tracking-wider uppercase">{t.checker}</span>: {t.outcome.replace('_', ' ')}
            {t.checker === 'wikidata' && ` in ${seconds(t.ms)}${t.cached ? ' (cached)' : ''}`}
            {t.problem && <span className="text-string"> — {t.problem}</span>}
            {(t.found ?? []).map((f, j) => (
              <div key={j} className="pl-3 text-ink-soft">
                found: {f}
              </div>
            ))}
            {t.queryUrl && (
              <a href={t.queryUrl} target="_blank" rel="noreferrer" className="pl-3 underline">
                Open this query on Wikidata
              </a>
            )}
          </li>
        ))}
      </ul>
      {e.diagnosis?.status === 'pending' && <p className="mt-1 text-ink-soft">Why not? Asking Wikidata…</p>}
      {e.diagnosis?.status === 'failed' && <p className="mt-1 text-string">Why not? Couldn't ask: {e.diagnosis.problem}</p>}
      {e.diagnosis?.status === 'done' && (
        <pre className="mt-1 font-type text-[11px] leading-5 whitespace-pre-wrap">{formatDiagnosis(e.diagnosis.found, e).join('\n')}</pre>
      )}
    </li>
  );
}
