// "Find a spot" (suggest.ts): whatever the app asks for, the ghosts are
// legal, affordable where the town can afford any answer, and of the kind
// asked for, at every stage a town goes through.

import { describe, expect, it } from 'vitest';
import * as HT from '../../../src/lib/games/hometowns/hometowns';
import { BOTS, applyCommand, catchUp, paramsFor, viewOf, type TownState } from '../src/engine';
import { askOfWant, cleanAsk, suggest } from '../src/suggest';
import { previewPlan } from '../src/plan/plan';
import type { Source } from '../src/controller';

const T0 = Date.UTC(2026, 9, 27, 9, 0, 0);

/** A founded hamlet, played for `days` by the Balanced bot (three sessions a day). */
function county(days: number) {
  const room = HT.createRoom({ id: 'suggest-1', host: { id: 'h', name: 'Mayor' }, invite: [], difficulty: 'easy' as never, now: T0 });
  HT.start(room, 'h', T0);
  HT.moves.found(room, 'h', { moveId: 'f', site: 0, nameParts: ['Oak', 'vale'], avatar: 'otter', flag: 1 }, T0 + 1000);
  const c = room.county;
  let seed = 7;
  const rng = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32);
  const session = (at: number) => {
    catchUp(c, at, Infinity);
    const v = viewOf(c, 's1', at)!;
    for (const cmd of BOTS.balanced.policy(v, rng))
      try {
        applyCommand(c, { seat: 's1', isParent: true, profile: 'adult' }, cmd, at);
      } catch {
        // A plan the town can no longer afford: a bot shrugs.
      }
  };
  let now = T0 + 2000;
  for (let k = 0; k < 12; k++) {
    if (days > 0 && k % 4 === 0) session(now);
    now += 11_000;
    HT.moves.sprint(room, 'h', { moveId: `s${k}` }, now);
  }
  for (let k = 1; k <= days * 3; k++) {
    now = T0 + k * 8 * 3_600_000 + 60_000;
    c.lastHelloAt = now;
    session(now);
  }
  const wire = HT.toWire(room, 'h', now).me!;
  const source: Source = {
    town: wire.town as TownState,
    snapshot: wire.snapshot!,
    ctx: { townIndex: 0, dayIndex: c.dayIndex, rivalry: 'friendly', mishaps: 'mild', paramsVersion: 'v1', profile: 'adult' },
    at: now,
    derived: wire.derived ?? null,
    tickMs: c.tickMs,
    msToRegionalDay: 3_600_000,
    live: false,
  };
  return source;
}

const preview = (s: Source, ask: string) => {
  const ops = suggest(s, ask);
  return { ops, p: previewPlan(s.town, ops, { params: paramsFor('v1'), dayIndex: s.ctx.dayIndex, profile: 'adult' }) };
};

describe('suggested plans', () => {
  const hamlet = county(0);
  const town = county(9);

  it('answers a new hamlet’s first asks with plans the engine takes', () => {
    expect(hamlet.town.tier).toBe(0);
    for (const ask of ['next', 'zone:homes', 'zone:shops', 'zone:industry', 'zone:farms', 'build:school', 'build:water', 'build:park', 'check:people', 'check:water90', 'check:market', 'check:school', 'check:green70', 'check:approval50']) {
      const { ops, p } = preview(hamlet, ask);
      expect(ops.length, ask).toBeGreaterThan(0);
      expect(p.refused, ask).toBeNull();
    }
  });

  it('gives what was asked for', () => {
    expect(suggest(hamlet, 'zone:shops').some((o) => o.op === 'zone' && o.zone === 'shops')).toBe(true);
    expect(suggest(hamlet, 'build:school').some((o) => o.op === 'place' && o.id === 'schoolHouse')).toBe(true);
    expect(suggest(hamlet, 'build:well').some((o) => o.op === 'place' && o.id === 'well')).toBe(true);
  });

  it('answers a grown town too, and says nothing for what is locked or unknown', () => {
    expect(town.town.tier).toBeGreaterThanOrEqual(1);
    for (const ask of ['next', 'zone:homes', 'build:health', 'build:police', 'build:fire', 'build:park', 'check:surgery70', 'check:primary80']) {
      const { ops, p } = preview(town, ask);
      expect(ops.length, ask).toBeGreaterThan(0);
      for (const o of p.ops) expect(o.error, ask).toBeNull();
    }
    expect(suggest(hamlet, 'build:university')).toEqual([]);
    expect(suggest(hamlet, 'build:nonsense')).toEqual([]);
    expect(suggest(hamlet, 'want:talk.tax')).toEqual([]);
  });

  it('turns a needs bubble into the first thing missing', () => {
    const derived = { needs: [{ cohort: 0, tier: 0, items: [{ key: 'water', met: 1, buildable: true }, { key: 'shop', met: 0.1, buildable: true }] }] };
    expect(askOfWant('needs.0', derived as never)).toBe('zone:shops');
    expect(askOfWant('homes', null)).toBe('zone:homes');
  });

  it('refuses asks that are not well formed', () => {
    expect(cleanAsk('build:school')).toBe('build:school');
    expect(cleanAsk('next')).toBe('next');
    for (const bad of ['', 'build:', 'run:rm', 'build:<img>', 7, null, 'build:' + 'a'.repeat(40)]) expect(cleanAsk(bad)).toBeNull();
  });
});
