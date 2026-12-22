// The drawings from the question mark to the valley: every one must paint from
// nothing to millions, held or moving, and say only what is true.
import { describe, expect, it } from 'vitest';
import { answer, badBars, BARS, frameOf as markFrame, question, RIBS, ripple } from './ask';
import { mix } from './brush';
import type { Ctx, Moment, Painting } from './clock';
import { echo, heights, LINES } from './echo';
import { body, prints, pulseAt, ROUND } from './heart';
import { PAINTS, ROLES, type Palette } from './palette';
import { DEEPEST, depthWords, dive, farWords, LINE_M, metresOf, sea, SLICES } from './sea';
import { clearOf, compass, frameOf, groundFor, leanOf, lightOf, placesFor, sky, skyFrom, sunWords, sunY, townLines, WEATHER_WORDS } from './sky';
import { dotOn, spiral } from './spiral';
import { perHole, reading, tape } from './tape';
import { layValley, valley } from './valley';
import { along, END_TO_END, layTrack, nearest, trackFor, walk, walkWords } from './walk';
import { VITALS_DEFAULTS, type VitalsState, type WeatherCondition } from '$lib/vitals/state';

const COUNTS = [0, 1, 2, 7, 173, 25_945, 1_290_000];
const SIZES = [[1440, 800, false], [320, 420, true]] as const;
const colours = Object.fromEntries([...ROLES, ...PAINTS].map((n, i) => [n, `rgb(${i}, 2, 3)`])) as Palette;
const moment = (over: Partial<Moment> = {}): Moment => ({ t: 3, age: 3, changed: 1000, still: false, small: false, colours, at: null, now: 5000, into: 1, out: 0, sheet: null, ...over });

/** Counts what it is asked to draw; anything that is not a real number is a broken drawing. */
function fakeCtx() {
  const calls: Record<string, number> = {};
  const words: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (own, key: string) => {
      if (key in own) return own[key];
      if (key === 'canvas') return undefined;
      return (...args: unknown[]) => {
        calls[key] = (calls[key] ?? 0) + 1;
        if (typeof args[0] === 'string') words.push(args[0]);
        for (const a of args.flat()) if (typeof a === 'number' && !Number.isFinite(a)) throw new Error(`${key} was given ${a}`);
        if ((key === 'arc' && (args[2] as number) < 0) || (key === 'ellipse' && ((args[2] as number) < 0 || (args[3] as number) < 0))) throw new Error(`${key} was given a radius below nought`);
        if (key === 'createLinearGradient') return { addColorStop: () => {} };
        return key === 'measureText' ? { width: (args[0] as string).length * 60 } : undefined;
      };
    },
  });
  return { ctx: ctx as unknown as Ctx, calls, words };
}
/** Paints it arriving, moving, pointed at, late on and held. Returns the held one. */
function run<D, L>(p: Painting<D, L>, data: D) {
  let held = fakeCtx();
  for (const [w, h, small] of SIZES) {
    const size = { w, h };
    const lay = p.lay ? p.lay(size, data, null, { small, colours }) : (null as L);
    for (const over of [{ age: 0, t: 0 }, { age: 1.1, t: 9 }, { t: 1234.5, age: 600, at: { x: 40, y: 60 } }]) p.paint(fakeCtx().ctx, size, lay, moment({ small, ...over }), data);
    held = fakeCtx();
    p.paint(held.ctx, size, lay, moment({ small, still: true, age: 1000, t: 77 }), data);
  }
  return held;
}
const daysOf = (f: (i: number) => number) => Array.from({ length: 28 }, (_, i) => ({ date: `2026-12-${String(i + 1).padStart(2, '0')}`, count: f(i) }));

describe('the question and the answer', () => {
  it('paint from nobody asking to thousands', () => {
    for (const count of COUNTS) for (const share of [null, 0, 0.98, 1]) {
      run(question, { count, share });
      run(answer, { count, share });
    }
  });
  it('are one rib a question and one bar a tool, plus nothing', () => {
    expect(run(question, { count: 118, share: 0.24 }).calls.fillRect).toBe(118);
    expect(run(answer, { count: 173, share: 0.98 }).calls.fillRect).toBe(173);
    expect(run(question, { count: 5900, share: 0.24 }).calls.fillRect).toBeLessThanOrEqual(RIBS);
    expect(run(answer, { count: 8650, share: 0.98 }).calls.fillRect).toBeLessThanOrEqual(BARS);
  });
  it('count the failures, and never hide the only one', () => {
    expect(badBars(173, 0.98, 1)).toBe(3);
    expect(badBars(8650, 0.9999, 50)).toBe(1);
    expect(badBars(173, 1, 1)).toBe(0);
    expect(badBars(173, null, 1)).toBe(0);
  });
  it('take turns', () => {
    for (let t = 0; t < 10; t += 0.05) {
      const busy = [ripple(t, 'ask'), ripple(t, 'answer')].filter((p) => p > 0 && p < 1);
      expect(busy.length).toBeLessThan(2);
    }
  });
});

describe('the two marks', () => {
  it('fill their halves without leaving them, and leave the words their corner', () => {
    for (const [w, h] of [[720, 852], [960, 1032], [640, 760], [195, 290], [160, 240], [450, 380]]) {
      const ask = markFrame({ w, h }, 'ask');
      expect(ask.left + (202 + 184) * ask.k).toBeLessThanOrEqual(w);
      expect(ask.top + 552 * ask.k).toBeLessThanOrEqual(h);
      const reply = markFrame({ w, h }, 'answer');
      expect(reply.left + (202 - 135) * reply.k).toBeGreaterThanOrEqual(0);
      if (w < 600) continue;
      // The words are 39% of the half, beside the question's tail and the answer's foot.
      expect(ask.left + (202 - 46) * ask.k).toBeGreaterThan(w * 0.39 + 24);
      expect(reply.left + (202 + 80) * reply.k).toBeLessThan(w * 0.61 - 24);
    }
  });
});

describe('the spiral', () => {
  it('paints any number of calls on any number of arms', () => {
    for (const sessions of COUNTS) for (const toolCalls of [0, 1, sessions * 193]) run(spiral, { sessions, toolCalls });
  });
  it('shares the calls out evenly', () => {
    const arms = new Map<number, number>();
    for (let k = 0; k < 25_945; k++) arms.set(dotOn(k, 25_945, 134).arm, (arms.get(dotOn(k, 25_945, 134).arm) ?? 0) + 1);
    expect(arms.size).toBe(134);
    expect(Math.max(...arms.values()) - Math.min(...arms.values())).toBeLessThanOrEqual(1);
  });
});

describe('the sea', () => {
  it('is measured in 12 point type', () => {
    expect(LINE_M * 6).toBeCloseTo(0.0254);
    expect(Math.round(metresOf(1_900_000))).toBe(8043);
    expect([0, 0.004, 0.3, 12.4, 8043].map(depthWords)).toEqual(['0 cm', '1 cm', '30 cm', '12 m', '8,043 m']);
    expect([1, 700, 1000, 8043, 10_900].map(farWords)).toEqual(['1 metre', '700 metres', '1 kilometre', '8 kilometres', '11 kilometres']);
  });
  it('only mentions what the strip gets past, with room for each', () => {
    for (const lines of [0, 1, 95_490, 1_900_000, 95_000_000]) for (const tests of [null, 0, 168_068, 8_000_000]) {
      const d = dive(lines, tests);
      expect(d.floor).toBeLessThanOrEqual(DEEPEST);
      expect(d.lines).toBeLessThanOrEqual(1);
      d.marks.forEach((m, i) => {
        expect(m.m).toBeLessThan(d.floor);
        if (i) expect(m.at - d.marks[i - 1].at).toBeGreaterThanOrEqual(0.0549);
      });
      const phone = d.marks.filter((m) => m.small);
      phone.forEach((m, i) => i && expect(m.at - phone[i - 1].at).toBeGreaterThanOrEqual(0.1249));
      if (d.floor) for (let i = 0; i < SLICES; i++) run(sea, { i, floor: d.floor, lines: d.lines, tests: d.tests });
    }
  });
  it('stops at the deepest place there is, and says how much is left over', () => {
    expect(dive(1_900_000, 167_000).over).toBe(0);
    expect(dive(95_000_000, 167_000)).toMatchObject({ floor: DEEPEST, lines: 1 });
    expect(farWords(dive(95_000_000, null).over)).toBe('391 kilometres');
  });
});

describe('RELEASED', () => {
  it('always fills the block, whatever the swell is doing', () => {
    for (const n of [1, 2, 5, LINES, 400]) for (const t of [0, 1.3, 50]) for (const pull of [null, { line: 1, column: 3 }]) {
      const h = heights(n, 3, t, pull);
      const sum = h.reduce((s, v) => s + v, 0);
      expect(h).toHaveLength(Math.min(LINES, n));
      expect(h.every((v) => v > 0)).toBe(true);
      if (n > 1) expect(sum).toBeCloseTo(1);
      else expect(sum).toBeLessThanOrEqual(1);
    }
    expect(heights(1, 0, null, null)).toEqual([1]);
  });
  it('is one line a release, and an outline when there were none', () => {
    for (const n of COUNTS) run(echo, n);
    expect(run(echo, 5).calls.fillText).toBe(5 * 'RELEASED'.length);
    expect(run(echo, 0).calls).toMatchObject({ strokeText: 'NOT YET'.length });
    // Filled again with the ground, so only the outside of each letter shows.
    expect(run(echo, 0).calls.fillText).toBe('NOT YET'.length);
  });
  it('punches one hole a release until the busiest day is too tall', () => {
    for (const n of COUNTS) run(tape, daysOf((i) => (i % 3 ? n : 0)));
    run(tape, []);
    expect(perHole(daysOf((i) => i % 13))).toBe(1);
    expect(perHole(daysOf(() => 600))).toBe(50);
    expect(perHole([])).toBe(1);
    // The reader is parked on today when held, and says what it is over.
    expect(run(tape, daysOf((i) => i)).words).toContain('Mon 28 Dec: 27');
  });
  it('reads a day a second, and starts again', () => {
    expect([0.99, 1.99, 26.99].map((t) => reading(t, 28))).toEqual([1, 2, 27]);
    for (let t = 0; t < 90; t += 0.07) expect(reading(t, 28)).toBeGreaterThanOrEqual(0);
    expect(reading(5, 0)).toBe(0);
  });
});

describe('the window', () => {
  const feed = (over: Partial<VitalsState> = {}): VitalsState => ({ ...VITALS_DEFAULTS, town: 'Sampleton', sources: { heartRate: false, weather: true }, sun: { alt: 20, rising: true }, ...over });
  const kinds = Object.keys(WEATHER_WORDS) as WeatherCondition[];
  it('paints all six kinds of weather, day and night, sun or no sun', () => {
    for (const weather of [null, ...kinds]) for (const [sun, wind] of [[null, 0], [-90, 14], [-20, 130], [-3, 0], [0, 14], [34, 130], [90, 14]] as const) run(sky, { weather, wind, from: 307, sun, dark: sun === null });
  });
  it('reads nothing the feed has not vouched for', () => {
    expect(skyFrom(feed({ sources: { heartRate: true, weather: false } }))).toMatchObject({ weather: null, wind: 0 });
    expect(skyFrom(feed({ sun: null })).sun).toBeNull();
    expect(skyFrom(null)).toMatchObject({ weather: null, sun: null });
    expect(skyFrom(undefined).weather).toBeNull();
  });
  it('changes the words with the light', () => {
    expect([null, -20, -3, 0, 20].map((s) => lightOf(s, true))).toEqual(['night', 'night', 'twilight', 'twilight', 'day']);
    expect(groundFor('day', 'rain')).toBe('pale');
    expect(groundFor('day', 'thunderstorm')).toBe('petrol');
    expect(sunWords(-20, false)).toBe("The sun is 20° below the horizon. That's as dark as it gets.");
    expect(sunWords(34, true)).toBe('The sun is 34° up and climbing.');
    expect(sunWords(0, true)).toBe('The sun is on the horizon.');
  });
  it('knows its compass, and leans rain the right way', () => {
    expect([0, 307, 359, 180, -90, NaN].map(compass)).toEqual(['north', 'north west', 'north', 'south', 'west', 'north']);
    // Wind from the west blows things to the east: to the right, looking north.
    expect(leanOf(14, 270)).toBeCloseTo(14 / 3.6 / 6.5);
    expect(leanOf(14, 90)).toBeLessThan(0);
    expect(Math.abs(leanOf(900, 270))).toBeLessThanOrEqual(1.6);
  });
  it('keeps the sun in the sky by day and in the ground by night', () => {
    for (const small of [true, false]) for (const alt of [-90, -40, -18, -1, 0, 30, 62, 90]) {
      const { ground, deepest } = frameOf(alt, small);
      const y = sunY(alt, 900 - ground, ground, deepest, small, 900);
      expect(alt < 0 ? y > 900 - ground && y < 900 : y > 40 && y < 900 - ground).toBe(true);
    }
  });
  it('keeps the cups off the sun, and the rain off the words', () => {
    for (const [w, small] of [[320, true], [390, true], [820, true], [821, false], [1100, false], [1440, false], [1920, false]] as const) for (const sun of [null, 0, 30]) {
      const p = placesFor(w, sun, small);
      expect(Math.abs(p.sun - p.mast)).toBeGreaterThan(p.r * 1.56 + p.cups);
    }
    expect(clearOf(200, 300, 1440, 640, false)).toBeLessThan(0.2);
    expect(clearOf(1200, 300, 1440, 640, false)).toBe(1);
    expect(clearOf(200, 600, 390, 640, true)).toBe(1);
  });
  it('breaks a long town name once, and never a short one', () => {
    expect(townLines('Leeds').lines).toEqual(['Leeds']);
    expect(townLines('Manchester').lines).toEqual(['Manchester']);
    expect(townLines('Newcastle upon Tyne').lines).toHaveLength(2);
    expect(townLines('Stratford-upon-Avon').lines.join('')).toBe('Stratford-upon-Avon');
    expect(townLines('').em).toBeGreaterThan(0);
  });
});

describe('the long walk', () => {
  it('is on a fixed scale, so January looks like January', () => {
    expect([0, 46, 2310, 2500, 2501, 9000, 115_500].map(trackFor)).toEqual([2500, 2500, 2500, 2500, 5000, 10_000, 250_000]);
    const track = layTrack({ w: 1440, h: 780 }, false);
    expect((46 / trackFor(46)) * track.long).toBeLessThan(track.long * 0.02);
  });
  it('mentions the road home only once it has been walked', () => {
    expect(walkWords(0)).toBeNull();
    expect(walkWords(46)).toBe("That's a marathon, taken at a stroll.");
    expect(walkWords(END_TO_END)).not.toMatch(/home|Groats/);
    expect(walkWords(2310)).toContain('and 903 km of the way home again');
    expect(walkWords(115_500)).toContain('82 times over');
    for (const km of COUNTS) expect(walkWords(km) ?? '').not.toMatch(/-|NaN/);
  });
  it('is one unbroken line', () => {
    for (const [w, h, small] of SIZES) {
      const track = layTrack({ w, h }, small);
      let was = along(track, 0);
      for (let s = 0; s <= track.long; s += 5) {
        const at = along(track, s);
        expect(Math.hypot(at.x - was.x, at.y - was.y)).toBeLessThan(6);
        expect(at.x >= 0 && at.x <= w && at.y >= 0 && at.y <= h).toBe(true);
        was = at;
      }
    }
  });
  it('paints any distance, and finds the pointer', () => {
    for (const km of COUNTS) run(walk, km);
    const track = layTrack({ w: 1440, h: 780 }, false);
    expect(nearest(track, 300, track.pitch / 2)).toBeCloseTo(300);
    expect(nearest(track, 300, 390)).toBeNull();
  });
});

describe('me', () => {
  it('beats twice a beat, and not at all without a reading', () => {
    expect(pulseAt(0.09)).toBeGreaterThan(pulseAt(0.29));
    expect(pulseAt(0.7)).toBeLessThan(0.01);
    for (const bpm of [null, 1, 64, 5000]) for (const steps of [null, ...COUNTS]) run(body, { bpm, steps });
  });
  it('is one print for every hundred steps, then more', () => {
    expect(prints(null)).toEqual({ per: 100, marks: 0 });
    expect(prints(1)).toEqual({ per: 100, marks: 1 });
    expect(prints(11_300)).toEqual({ per: 100, marks: 113 });
    expect(prints(565_000).marks).toBeLessThanOrEqual(ROUND * 2);
  });
});

describe('the valley', () => {
  it('has a ridge, a lantern and a hut for each, and no figure it was not given', () => {
    const lay = layValley({ w: 1440, h: 850 }, { day: 412, generation: 6, invented: 38, places: 57 }, false);
    expect([lay.rays, lay.ridges.length, lay.lanterns.length, lay.huts.flat().length]).toEqual([412, 6, 38, 57]);
    const none = layValley({ w: 1440, h: 850 }, { day: 1, generation: null, invented: null, places: null }, false);
    expect([none.lanterns.length, none.huts.flat().length]).toEqual([0, 0]);
  });
  it('paints from its first day to its twenty-thousandth', () => {
    for (const n of [null, ...COUNTS]) run(valley, { day: n ?? 1, generation: n, invented: n, places: n });
  });
});

describe('mixing', () => {
  it('goes from one colour to the other', () => {
    expect(mix('rgb(0, 0, 0)', 'rgb(200, 100, 50)', 0.5)).toBe('rgb(100, 50, 25)');
    expect(mix('transparent', 'rgb(0, 0, 0)', 0.5)).toBe('transparent');
  });
});
