import { describe, expect, it, vi } from 'vitest';
import type { LinkChecker } from '../../src/core/validation';
import { CheckLog, formatDiagnosis, formatEntry, LoggingChecker } from '../../src/services/checkLog';

const names: Record<string, string> = { Q1426: 'Roger Federer', Q847: 'tennis' };
const name = (id: string) => names[id] ?? id;

describe('check log', () => {
  it('records each check, newest first, with what each checker did', async () => {
    const inner: LinkChecker = {
      check: async () => ({
        ok: false,
        reason: 'UNAVAILABLE',
        trace: [
          { checker: 'curated', outcome: 'no_link', ms: 0 },
          { checker: 'wikidata', outcome: 'unavailable', ms: 8000, problem: 'query.wikidata.org timed out: no answer within 8 s' },
        ],
      }),
    };
    const log = new CheckLog();
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    await new LoggingChecker(inner, log, name).check('Q1426', 'Q847');
    await new LoggingChecker(inner, log, name).check('Q847', 'Q1426');
    const [latest, first] = log.getEntries();
    expect(latest!.n).toBe(2);
    expect(first).toMatchObject({ from: 'Q1426', to: 'Q847', fromName: 'Roger Federer', result: 'unavailable' });
    expect(first!.diagnosis).toBeUndefined(); // only after a dead end, and only when switched on
    const text = formatEntry(first!);
    expect(text).toContain("Roger Federer (Q1426) → tennis (Q847)");
    expect(text).toContain("COULDN'T CHECK (no strike)");
    expect(text).toContain('wikidata: unavailable in 8.00 s — query.wikidata.org timed out: no answer within 8 s');
    expect(info).toHaveBeenCalledTimes(2);
    expect(formatEntry({ ...first!, trace: [{ checker: 'wikidata', outcome: 'no_link', ms: 5, queryUrl: 'https://query.wikidata.org/#SELECT' }] })).not.toContain('SELECT');
    info.mockRestore();
  });

  it('after a dead end, adds what Wikidata does record between the two', async () => {
    const inner: LinkChecker = { check: async () => ({ ok: false, reason: 'NO_RELATIONSHIP' }) };
    const log = new CheckLog();
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const diagnose = vi.fn(async () => ({
      statements: [{ direction: 'forward' as const, property: 'P1412', propertyLabel: 'languages spoken', rank: 'normal' }],
      twoStep: [],
    }));
    await new LoggingChecker(inner, log, name, diagnose).check('Q1426', 'Q847');
    await vi.waitFor(() => expect(log.getEntries()[0]!.diagnosis?.status).toBe('done'));
    expect(log.toText()).toContain('Roger Federer —languages spoken (P1412)→ tennis  [normal; not an approved link type]');
  });

  it('explains an empty diagnosis', () => {
    expect(formatDiagnosis({ statements: [], twoStep: [] }, { fromName: 'A', toName: 'B' })[0]).toMatch(/records nothing directly/);
  });
});
