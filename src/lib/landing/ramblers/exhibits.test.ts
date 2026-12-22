import { describe, expect, it } from 'vitest';
import { actFor, anchorFor, cueBeats, everyLine, quoted, remark, TOPICS, visitBeats, type Cue, type ExhibitFacts, type Said } from './exhibits';
import { wrap } from './talk';
import { buildWorld } from './world';

const FULL: ExhibitFacts = {
  here: 3, visitors: 1016, views: 2032, month: 24_310, today: 209, best: 1409,
  top: [{ label: 'Local Plan Navigator', views: 499 }, { label: 'National Curriculum Explorer', views: 83 }],
  stories: 1325, feeds: 13, opened: 49, argued: { source: 'A Very Long News Source Indeed', comments: 1257 },
  callsYesterday: 2265, callsWeek: 11_993, models: [{ name: 'claude haiku 4.5', share: 0.38 }, { name: 'others', share: 0.12 }],
  runs: 1349, jobs: 14, clean: 0.994, questions: 173, worth: 0.58, tools: 1173, toolsClean: 0.98, sessions: 134, toolCalls: 125_945,
  lines: 2_431_009, tests: 178_274, released: 12, releases: 1180, town: 'Stockton-on-Tees and Thornaby', sky: 'Thunderstorm', temp: -3, wind: 109,
  km: 1781, steps: 2_411_324, bpm: 164, stepsToday: 13_022, valleyDay: 3963, generation: 128, invented: 1235, places: 192,
  posts: ['A much bigger bucket than the one I had before: notes on storage', 'Short one'],
};
const NOUGHT = Object.fromEntries(Object.entries(FULL).map(([k, v]) => [k, typeof v === 'number' ? 0 : v])) as ExhibitFacts;
const ONE = Object.fromEntries(Object.entries(FULL).map(([k, v]) => [k, typeof v === 'number' ? 1 : v])) as ExhibitFacts;
const EMPTY: ExhibitFacts = {};
const ROLLS = [0, 0.3, 0.6, 0.99];
const CUES: Cue[] = ['hold', 'unhold', 'tuck', 'explain', 'back', 'slid', 'hanging'];

describe('exhibits', () => {
  it('keeps to the voice card in every line: lower case, no exclamation marks, no colons, three short rows', () => {
    const all = [FULL, NOUGHT, ONE, EMPTY].flatMap((f) => TOPICS.flatMap((t) => everyLine(t, f)));
    all.push(...CUES.flatMap((c) => ROLLS.flatMap((r) => cueBeats(c, () => r).map((b) => b.say?.()?.text ?? ''))));
    expect(new Set(all).size).toBeGreaterThan(110);
    for (const text of all) {
      expect(text).not.toMatch(/[!:]/);
      expect(text).toBe(text.toLowerCase());
      expect(text).not.toMatch(/undefined|null|nan\b|infinity/);
      expect(wrap(text).length, text).toBeLessThanOrEqual(3);
    }
  });

  it('never says a missing figure as a number, and always has something to say without one', () => {
    for (const t of TOPICS) {
      const lines = everyLine(t, EMPTY);
      expect(lines.length, t).toBeGreaterThanOrEqual(3);
      for (const text of lines) expect(text).not.toMatch(/\d/);
    }
  });

  it('says one of a thing properly', () => {
    for (const t of TOPICS) for (const text of everyLine(t, ONE)) expect(text).not.toMatch(/\b1 (\w+ )?(visitors|pages|views|stories|sources|comments|calls|jobs|kinds|questions|goes|sessions|lines|steps|places|versions)\b/);
  });

  it('starts with what is on the poster, and says everything once before anything twice', () => {
    for (const t of TOPICS) {
      const said: Said = new Map();
      const all = everyLine(t, FULL);
      const heard = all.map(() => remark(t, FULL, said)!.text);
      expect(new Set(heard).size, t).toBe(all.length);
      if (all.some((l) => /\d/.test(l))) expect(heard[0]).toMatch(/\d/);
      // And when he starts again it is not with the one he has just said.
      for (let i = 0; i < 20; i++) expect(remark(t, FULL, new Map(said), Math.random)!.text).not.toBe(heard.at(-1));
    }
  });

  it('says a figure as it is when he says it, not when he set off', () => {
    const f: ExhibitFacts = { bpm: 72 };
    const [first] = visitBeats('me', () => f, new Map(), () => 0);
    f.bpm = 81;
    expect(first.mode).toBe('pulse');
    expect(first.say?.()?.text).toBe('81 a minute. mine is drawn on');
  });

  it('has something to do at every poster', () => {
    for (const t of TOPICS) for (const r of ROLLS) expect(actFor(t, () => r)).toBeTruthy();
  });

  it('quotes titles short', () => {
    expect(quoted('Short one')).toBe('"short one"');
    expect(quoted('A much bigger bucket than the one I had before: notes')).toBe('"a much bigger bucket than..."');
  });

  it('stands above the interesting part of a section, facing it', () => {
    const w = buildWorld(
      [
        { key: 1, x1: 0, x2: 1200, y: 100 },
        { key: 2, x1: 100, x2: 500, y: 300 },
        { key: 3, x1: 100, x2: 900, y: 700 },
      ],
      { margin: 8, standOff: 8, jump: 52, drop: 160 },
    );
    const box = { x1: 100, x2: 900, top: 280, bottom: 800 };
    const a = anchorFor(w, box, { x: 400, y: 450 })!;
    expect([a.floor.y, a.x, a.face]).toEqual([300, 400, 0]);
    // Off the end of the floor: he stands at its end and faces it.
    const b = anchorFor(w, box, { x: 800, y: 350 })!;
    expect([b.floor.y, b.face]).toEqual([300, 1]);
    // Nothing runs through a box below everything.
    expect(anchorFor(w, { x1: 0, x2: 1200, top: 900, bottom: 1000 }, { x: 600, y: 950 })).toBeNull();
  });
});
