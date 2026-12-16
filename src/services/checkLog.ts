import type { EntityId } from '../core/types';
import type { CheckTrace, LinkChecker, LinkResult } from '../core/validation';
import { ALLOWED_PROPERTY_IDS } from '../core/wikidataRules';
import type { LinkDiagnosis } from './wikidataClient';

/**
 * The check log: every link check the game made this session, what each checker did, how long it
 * took, and — after a dead end, when switched on — what Wikidata does record between the two items.
 *
 * Shown in the "Check log" panel (open the game with ?debug, or run it with npm run dev) and printed
 * to the browser console. "Copy" puts it on the clipboard as text, ready to paste into a bug report.
 */
export interface CheckLogEntry {
  n: number;
  at: string; // ISO time
  from: EntityId;
  to: EntityId;
  fromName: string;
  toName: string;
  result: 'linked' | 'no_link' | 'too_broad' | 'unavailable';
  /** The sentence shown on the board, when linked. */
  explanation?: string;
  ms: number;
  trace: CheckTrace[];
  diagnosis?: { status: 'pending' } | { status: 'done'; ms: number; found: LinkDiagnosis } | { status: 'failed'; problem: string };
}

type Listener = () => void;

const RESULT_WORDS: Record<CheckLogEntry['result'], string> = {
  linked: 'LINKED',
  no_link: 'NO LINK (strike)',
  too_broad: 'TOO BROAD (no strike)',
  unavailable: "COULDN'T CHECK (no strike)",
};

const seconds = (ms: number) => `${(ms / 1000).toFixed(2)} s`;

export class CheckLog {
  private entries: readonly CheckLogEntry[] = [];
  private readonly listeners = new Set<Listener>();
  private count = 0;

  constructor(private readonly max = 200) {}

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** Newest first. A new array whenever something changes (for useSyncExternalStore). */
  getEntries = (): readonly CheckLogEntry[] => this.entries;

  add(entry: Omit<CheckLogEntry, 'n'>): CheckLogEntry {
    const full = { ...entry, n: ++this.count };
    this.entries = [full, ...this.entries].slice(0, this.max);
    this.emit();
    return full;
  }

  update(n: number, patch: Partial<CheckLogEntry>): void {
    this.entries = this.entries.map((e) => (e.n === n ? { ...e, ...patch } : e));
    this.emit();
  }

  clear(): void {
    this.entries = [];
    this.emit();
  }

  /** The whole log as plain text, oldest first. */
  toText(): string {
    return [...this.entries].reverse().map((e) => formatEntry(e)).join('\n\n');
  }

  private emit() {
    for (const l of this.listeners) l();
  }
}

/** One entry as plain text: what a person would want in a bug report. */
// The query itself is left out: it is several thousand characters, and the IDs are enough to rebuild it
// (linkQuery). The panel still links to it.
export function formatEntry(e: CheckLogEntry): string {
  const lines = [`#${e.n} ${e.at}  ${e.fromName} (${e.from}) → ${e.toName} (${e.to})`, `  ${RESULT_WORDS[e.result]} in ${seconds(e.ms)}`];
  if (e.explanation) lines.push(`  "${e.explanation}"`);
  for (const t of e.trace) {
    const head = `  ${t.checker}: ${t.outcome}${t.checker === 'wikidata' ? ` in ${seconds(t.ms)}${t.cached ? ' (cached)' : ''}` : ''}`;
    lines.push(t.problem ? `${head} — ${t.problem}` : head);
    for (const f of t.found ?? []) lines.push(`    found: ${f}`);
  }
  const d = e.diagnosis;
  if (d?.status === 'pending') lines.push('  why not: asking Wikidata…');
  if (d?.status === 'failed') lines.push(`  why not: couldn't ask (${d.problem})`);
  if (d?.status === 'done') lines.push(...formatDiagnosis(d.found, e).map((l) => `  ${l}`));
  return lines.join('\n');
}

/** "Wikidata does record: Roger Federer —sport (P641)→ tennis [not an approved link]". */
export function formatDiagnosis(d: LinkDiagnosis, e: Pick<CheckLogEntry, 'fromName' | 'toName'>): string[] {
  if (d.statements.length === 0 && d.twoStep.length === 0)
    return ['why not: Wikidata records nothing directly between them, and no two-step path from either side.'];
  const approved = (p: string) => (ALLOWED_PROPERTY_IDS.includes(p) ? 'approved type' : 'not an approved link type');
  const ends = (dir: 'forward' | 'reverse') => (dir === 'forward' ? [e.fromName, e.toName] : [e.toName, e.fromName]);
  const out = ['why not — what Wikidata does record:'];
  for (const s of d.statements) {
    const [a, b] = ends(s.direction);
    const note = s.rank === 'deprecated' ? 'marked deprecated (wrong or outdated), so never counts' : approved(s.property);
    out.push(`  ${a} —${s.propertyLabel} (${s.property})→ ${b}  [${s.rank}; ${note}]`);
  }
  for (const t of d.twoStep) {
    const [a, b] = ends(t.direction);
    out.push(
      `  ${a} —${t.first.label} (${t.first.property})→ ${t.mid.label} (${t.mid.id}) —${t.second.label} (${t.second.property})→ ${b}  [two steps: try ${t.mid.label} in between]`,
    );
  }
  return out;
}

/**
 * Wraps the game's checker: records every check in the log and the console. After a dead end, and
 * only if `diagnose` is given, asks Wikidata what it does record between the two (see CheckLog).
 */
export class LoggingChecker implements LinkChecker {
  constructor(
    private readonly inner: LinkChecker,
    private readonly log: CheckLog,
    private readonly name: (id: EntityId) => string,
    private readonly diagnose?: (from: EntityId, to: EntityId) => Promise<LinkDiagnosis>,
  ) {}

  async check(from: EntityId, to: EntityId): Promise<LinkResult> {
    const started = Date.now();
    const result = await this.inner.check(from, to);
    const entry = this.log.add({
      at: new Date(started).toISOString(),
      from,
      to,
      fromName: this.name(from),
      toName: this.name(to),
      result: result.ok
        ? 'linked'
        : result.reason === 'TOO_BROAD'
          ? 'too_broad'
          : result.reason === 'UNAVAILABLE'
            ? 'unavailable'
            : 'no_link',
      ...(result.ok ? { explanation: result.edge.explanation } : {}),
      ms: Date.now() - started,
      trace: result.trace ?? [],
      ...(this.diagnose && !result.ok && result.reason === 'NO_RELATIONSHIP' ? { diagnosis: { status: 'pending' as const } } : {}),
    });
    console.info(`[six-degrees] ${formatEntry(entry)}`);
    if (entry.diagnosis) void this.explainDeadEnd(entry);
    return result;
  }

  private async explainDeadEnd(entry: CheckLogEntry) {
    const started = Date.now();
    try {
      const found = await this.diagnose!(entry.from, entry.to);
      const diagnosis = { status: 'done' as const, ms: Date.now() - started, found };
      this.log.update(entry.n, { diagnosis });
      console.info(`[six-degrees] #${entry.n} ${entry.fromName} → ${entry.toName}\n${formatDiagnosis(found, entry).join('\n')}`);
    } catch (e) {
      this.log.update(entry.n, { diagnosis: { status: 'failed', problem: e instanceof Error ? e.message : String(e) } });
    }
  }
}
