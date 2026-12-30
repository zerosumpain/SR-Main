import { describe, expect, it } from 'vitest';
import { recipeFor, SOURCE_HINTS } from './kinds';
import { adapterFor } from './sources/registry';
import { RESEARCH_KINDS } from './types';

const all = RESEARCH_KINDS.map(recipeFor);

describe('recipes', () => {
  it('name sources that exist, free ones first, with a way to word a search for each', () => {
    for (const r of all) {
      const paid = r.sources.map((id) => adapterFor(id)?.paid);
      expect(paid, r.kind).not.toContain(undefined);
      expect(paid[0], r.kind).toBe(false);
      expect(paid.indexOf(true) === -1 || paid.indexOf(true) === paid.length - 1, r.kind).toBe(true);
    }
    for (const id of all.flatMap((r) => r.sources)) expect(SOURCE_HINTS[id], id).toBeTruthy();
  });

  it('really differ', () => {
    const differ = (pick: (r: (typeof all)[number]) => unknown) => expect(new Set(all.map((r) => JSON.stringify(pick(r)))).size).toBe(all.length);
    differ((r) => r.sources);
    differ((r) => r.planner);
    differ((r) => r.judge);
    differ((r) => r.doubter);
    differ((r) => r.sections.map((s) => s.key));
    differ((r) => r.writer);
  });

  it('keep the promises that code relies on', () => {
    expect(recipeFor('creative').tests).toBe('idea');
    expect(recipeFor('decision').setsCriteria).toBe(true);
    expect(recipeFor('evidence')).toMatchObject({ papersOnly: true });
    expect(recipeFor('evidence').sources).not.toContain('web');
    expect(recipeFor('organisation').publicRolesOnly).toBe(true);
    expect(recipeFor('nonsense' as never).kind).toBe('knowledge');
    for (const r of all) expect(new Set(r.sections.map((s) => s.key)).size).toBe(r.sections.length);
  });
});
