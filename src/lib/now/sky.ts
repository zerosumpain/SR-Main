/**
 * The weather through a window: the sky, the sun wherever it really is, the
 * rooftops, and whichever of the feed's six kinds of weather it is. The
 * ground is cut away, because at night the sun is still there, only lower.
 */
import type { WeatherCondition } from '$lib/vitals/state';
import type { NowVitals } from './vitals';
import { disc, mix, shape } from './brush';
import type { Again, Ctx, Moment, Painting, Size } from './clock';
import type { Ground, Palette } from './palette';
import { smooth, span } from './cuts/cut';
import { bump, clamp, easeOut, emWidth, lerp, noise } from './maths';

export interface SkyData {
  weather: WeatherCondition | null;
  /** km/h, and the way it is blowing from, in degrees. */
  wind: number;
  from: number;
  /** The sun, in degrees above the horizon; null when it isn't known. */
  sun: number | null;
  /** Whether it is dark, for when the sun isn't known. */
  dark: boolean;
}

/* ------------------------------------------------------------- the words */

export type Light = 'night' | 'twilight' | 'day';
export const lightOf = (sun: number | null, dark: boolean): Light => (sun === null ? (dark ? 'night' : 'day') : sun < -7 ? 'night' : sun < 3 ? 'twilight' : 'day');
/** The poster's ground, so the words on it change colour with the sky. A storm is dark at noon. */
export const groundFor = (light: Light, weather: WeatherCondition | null): Ground => (light === 'night' ? 'sky' : light === 'twilight' || weather === 'thunderstorm' ? 'petrol' : 'pale');

export const WEATHER_WORDS: Record<WeatherCondition, { name: string; day: string; night: string }> = {
  clear: { name: 'Clear', day: "Nothing up there to report. I'll take it.", night: "Nothing up there but stars. If you can't see any, blame the street lights." },
  cloudy: { name: 'Cloudy', day: 'The usual lid is on.', night: 'The usual lid is on. There may be stars above it.' },
  fog: { name: 'Fog', day: "There is a view. I'm taking it on trust.", night: "There is a view. I'm taking it on trust, and it's dark as well." },
  rain: { name: 'Rain', day: 'Falling, as it does.', night: 'Falling, as it does.' },
  snow: { name: 'Snow', day: 'Everything stops for this, mostly the trains.', night: 'Everything stops for this, mostly the trains.' },
  thunderstorm: { name: 'Thunderstorm', day: 'Best seen through glass.', night: 'Best seen through glass.' },
};
export function sunWords(alt: number, rising: boolean): string {
  if (alt === 0) return 'The sun is on the horizon.';
  if (alt > 0) return `The sun is ${alt}° up and ${rising ? 'climbing' : 'sinking'}.`;
  const how = alt < -18 ? "That's as dark as it gets." : alt < -12 ? 'The last of the glow is going, or just coming.' : alt < -6 ? 'Too dark to read outside.' : 'Still enough light to read by.';
  return `The sun is ${-alt}° below the horizon. ${how}`;
}
const POINTS = ['north', 'north east', 'east', 'south east', 'south', 'south west', 'west', 'north west'];
export const compass = (from: number): string => POINTS[((Math.round((Number.isFinite(from) ? from : 0) / 45) % 8) + 8) % 8];

/** The feed's reading as the drawing wants it, or nothing it hasn't vouched for. */
export function skyFrom(v: NowVitals | null | undefined): SkyData {
  const w = v?.sources.weather ? v.weather : null;
  const sun = typeof v?.sun?.alt === 'number' && Number.isFinite(v.sun.alt) ? clamp(v.sun.alt, -90, 90) : null;
  return { weather: w?.condition ?? null, wind: Math.max(0, w?.windSpeed || 0), from: w?.windDirection || 0, sun, dark: !w || (v?.dayPhase !== 'day' && v?.dayPhase !== 'dawn') };
}

/** The town, on one line or two, and how wide the longer one is in ems, so it can be made as big as fits. */
export function townLines(town: string): { lines: string[]; em: number } {
  const wide = (s: string) => [...s.toUpperCase()].reduce((n, ch) => n + (/[MW]/.test(ch) ? 0.2 : /[I ']/.test(ch) ? -0.38 : 0), emWidth(s.toUpperCase()));
  const words = town.trim().split(/(?<=[\s-])/);
  let lines = [town.trim()];
  if (town.length > 10 && words.length > 1) {
    const cuts = words.slice(1).map((_, i) => [words.slice(0, i + 1).join('').trim(), words.slice(i + 1).join('').trim()]);
    lines = cuts.sort((a, b) => Math.max(...a.map(wide)) - Math.max(...b.map(wide)))[0];
  }
  return { lines, em: Math.round(Math.max(...lines.map(wide)) * 1000) / 1000 };
}

/* ------------------------------------------------------------ the frame */

export interface Frame {
  /** Pixels of ground under the rooftops. */
  ground: number;
  /** How many degrees down the bottom edge is. */
  deepest: number;
}
/** At night the ground is cut open, deep enough to find the sun. By day there is nothing down there to see. */
export function frameOf(sun: number | null, small: boolean): Frame {
  const deepest = Math.max(26, sun === null ? 0 : -sun + 8);
  if (sun === null || sun >= 0) return { ground: small ? 60 : 74, deepest };
  return { ground: Math.round(lerp(small ? 210 : 200, small ? 264 : 244, clamp(-sun / 14))), deepest };
}
/** The stages of dark, each with its first degree below the horizon. */
export const DARKS = [
  { from: 0, says: 'Light enough to read' },
  { from: 6, says: 'Ships can still see the horizon' },
  { from: 12, says: 'The last of the glow' },
  { from: 18, says: 'Properly dark' },
] as const;

/* ---------------------------------------------------------- the painting */

interface House {
  x: number;
  w: number;
  h: number;
  roof: number;
  gable: boolean;
  chimney: number;
  back: boolean;
  panes: { x: number; y: number; id: number }[];
}
interface Puff {
  x: number;
  y: number;
  r: number;
}
export interface SkyLay {
  houses: House[];
  clouds: { y: number; w: number; speed: number; from: number; depth: number; puffs: Puff[] }[];
  mast: { x: number; y: number };
  z: number;
}

/** How far to the right the wind pushes, looking north: 1 is all of it, -1 is all of it the other way. */
export const eastward = (from: number): number => -Math.sin((from * Math.PI) / 180);
/** Rain leans by the wind's sideways speed against how fast a drop falls, about 6.5 metres a second. */
export const leanOf = (wind: number, from: number, fall = 6.5): number => clamp((eastward(from) * wind) / 3.6 / fall, -1.6, 1.6);

function street(w: number, z: number): House[] {
  const out: House[] = [];
  for (const back of [true, false]) {
    let x = back ? -40 : -16;
    for (let i = 0; i < 120 && x < w; i++) {
      const id = i + (back ? 500 : 0);
      const wide = (back ? 66 + noise(id) * 56 : 54 + noise(id) * 40) * z;
      const h = (back ? 66 + noise(id, 2) * 44 : 34 + noise(id, 2) * 22) * z;
      const panes = [];
      const across = Math.max(1, Math.round(wide / (26 * z)));
      for (let r = 0; r < Math.floor(h / (22 * z)); r++) for (let k = 0; k < across; k++) panes.push({ x: (wide * (k + 0.5)) / across - 4 * z, y: (9 + r * 21) * z, id: id * 31 + r * 7 + k });
      out.push({ x, w: wide, h, roof: (16 + noise(id, 3) * 12) * z, gable: noise(id, 4) > 0.55, chimney: 0.14 + noise(id, 5) * 0.6, back, panes });
      x += wide + (back ? noise(id, 6) * 34 * z : 0);
    }
  }
  return out;
}

/** The line the rooftops make against the sky, from left to right. */
export function skyline(houses: readonly House[], w: number, horizon: number): [number, number][] {
  const EVERY = 5;
  const tops = Array.from({ length: Math.ceil(w / EVERY) + 1 }, () => horizon);
  for (const p of houses) {
    const top = horizon - p.h;
    for (let k = Math.max(0, Math.ceil(p.x / EVERY)); k < tops.length && k * EVERY <= p.x + p.w; k++) {
      const u = clamp((k * EVERY - p.x) / p.w);
      const up = p.gable ? 1.25 * (1 - Math.abs(u * 2 - 1)) : Math.min(1, Math.min(u, 1 - u) * 6);
      tops[k] = Math.min(tops[k], top - p.roof * up);
    }
  }
  return tops.map((y, k) => [k * EVERY, y]);
}

export const sky: Painting<SkyData, SkyLay> = {
  // The ground the town stands on; its rooftops, all of them and then the front row alone; its windows, from left to right; and if there is a road, the line down the middle of it.
  mark: ({ w, h }, lay, d, { small }) => {
    const { ground } = frameOf(d.sun, small);
    const horizon = h - ground;
    const { z } = lay;
    const road = d.sun === null || d.sun >= 0 ? [[[0, horizon + ground * 0.68], [w, horizon + ground * 0.68]] as const] : [];
    const front = skyline(lay.houses.filter((p) => !p.back), w, horizon);
    const roofAt = (X: number) => front[clamp(Math.round((X / w) * (front.length - 1)), 0, front.length - 1)][1];
    const panes = lay.houses.flatMap((p) => p.panes.map((q) => ({ x: p.x + q.x, y: horizon - p.h + q.y, w: 8 * z, h: 11 * z, back: p.back })));
    const seen = panes.filter((b) => b.x > 0 && b.x < w && (!b.back || b.y + b.h < roofAt(b.x) - 4 * z));
    return { x: 0, y: horizon, w, h: ground, lines: [skyline(lay.houses, w, horizon), front, ...road], spots: seen.sort((a, b) => a.x - b.x).map(({ back: _, ...b }) => b) };
  },
  lay({ w, h }, d, _was, m) {
    const z = m.small ? 0.78 : 1.2;
    const { ground } = frameOf(d.sun, m.small);
    const many = d.weather === 'cloudy' ? 7 : d.weather === 'clear' || d.weather === null ? 0 : 6;
    const clouds = Array.from({ length: many }, (_, i) => {
      const wide = (m.small ? 170 : 300) + noise(i, 20) * (m.small ? 160 : 300);
      const deep = wide * 0.3;
      const puffs = Array.from({ length: 5 }, (_, k) => ({ x: ((k + 0.5) / 5) * wide, y: -deep * (0.25 + 0.42 * Math.sin(((k + 0.5) / 5) * Math.PI) * (0.7 + noise(i * 9 + k, 21) * 0.6)), r: deep * (0.34 + 0.22 * Math.sin(((k + 0.5) / 5) * Math.PI)) }));
      // Rain, snow and storms come out of a lid along the top; plain cloud is spread about.
      const y = d.weather === 'cloudy' ? h * 0.1 + noise(i, 22) * (h - ground) * 0.56 : -10 + noise(i, 22) * h * 0.12;
      return { y, w: wide, speed: 0.5 + noise(i, 23) * 0.8, from: noise(i, 24), depth: noise(i, 25), puffs };
    });
    return { houses: street(w, z), clouds, mast: { x: placesFor(w, d.sun, m.small).mast, y: h - ground - (m.small ? 210 : 315) }, z };
  },
  paint(x: Ctx, size: Size, lay: SkyLay, m: Moment, d: SkyData): Again {
    const { w, h } = size;
    const c = m.colours;
    const t = m.still ? 3 : m.t;
    const light = lightOf(d.sun, d.dark);
    const { ground, deepest } = frameOf(d.sun, m.small);
    const horizon = h - ground;
    const rise = m.still ? 1 : easeOut(m.age / 1.8);
    const wet = d.weather === 'rain' || d.weather === 'thunderstorm';

    if (light === 'night' && (d.weather === 'clear' || d.weather === null)) stars(x, w, horizon, t, m, c);
    const places = placesFor(w, d.sun, m.small);
    const sunAt = d.sun === null ? null : { x: places.sun, y: sunY(d.sun, horizon, ground, deepest, m.small, h) };
    if (sunAt && d.sun !== null && d.sun > -13 && d.sun < 12) glow(x, sunAt.x, horizon, w, c, 1 - Math.abs(d.sun + 1) / 13, d.weather);
    const bright = d.weather === 'clear' || d.weather === null || d.weather === 'cloudy';
    x.globalAlpha = bright ? 1 : d.weather === 'thunderstorm' ? 0.2 : 0.45;
    if (sunAt && d.sun !== null && d.sun >= 0) sun(x, sunAt.x, lerp(horizon + 40, sunAt.y, rise), places.r, t, c, bright);
    x.globalAlpha = 1;
    clouds(x, w, lay, d, t, c, light);
    if (light !== 'night' && bright) birds(x, w, horizon, t, m, d, c);
    if (d.weather === 'thunderstorm') bolt(x, w, horizon, m, c);
    if (wet) rain(x, w, horizon, m, d, c, light);
    vane(x, lay, horizon, d, t, c, light, places.cups);
    roofs(x, lay, horizon, d, t, c, light, m.out);
    if (d.weather === 'snow') snow(x, w, horizon, m, d, c);
    if (d.weather === 'fog') fog(x, w, horizon, t, c, light);

    // The ground, cut open.
    x.fillStyle = c.ink;
    x.fillRect(0, horizon, w, ground);
    if (d.sun !== null && d.sun < 0) {
      DARKS.forEach((s, i) => {
        const y = horizon + (s.from / deepest) * ground;
        const next = i + 1 < DARKS.length ? horizon + (DARKS[i + 1].from / deepest) * ground : h;
        x.fillStyle = mix(c.rust, c.ink, [0.12, 0.42, 0.68, 0.9][i]);
        x.fillRect(0, y, w, next - y);
        strata(x, i, w, y, next, c);
      });
      const y = lerp(horizon, sunAt!.y, rise);
      x.fillStyle = c.orange;
      x.globalAlpha = 0.14;
      disc(x, sunAt!.x, y, (m.small ? 62 : 92) + Math.sin(t * 0.8) * 5);
      x.globalAlpha = 1;
      sun(x, sunAt!.x, y, m.small ? 24 : 36, t, c, true);
    } else road(x, w, horizon, h, t, c, light, m.small);
    // Half the pictures are enough while something else is going on in front of it.
    return m.into === 1 && (m.age < 2 || wet || d.weather === 'snow') ? true : 'calm';
  },
};

/** The sun and the mast each have their own part of the sky, so the cups never land on its face. */
export function placesFor(w: number, sun: number | null, small: boolean): { sun: number; r: number; mast: number; cups: number } {
  const down = sun !== null && sun < 0;
  if (small) return { sun: w * (down ? 0.8 : 0.3), r: 38, mast: w * 0.8, cups: 38 };
  return { sun: w * 0.92, r: Math.min(66, w * 0.046), mast: w * 0.79, cups: Math.min(74, w * 0.052) };
}

/** To scale: a degree is the same height all the way up the sky, and the same all the way down. */
export function sunY(sun: number, horizon: number, ground: number, deepest: number, small: boolean, h: number): number {
  if (sun < 0) return horizon + (-sun / deepest) * ground;
  // On a phone the words stop 300 above the rooftops, and it keeps out of them.
  const top = small ? Math.max(horizon - 235, 70) : Math.min(120, h * 0.16);
  // 62° is as high as the sun gets over the south of England. Further south it can go higher.
  return lerp(horizon - (small ? 110 : 60), top, clamp(sun / Math.max(62, sun)));
}

function sun(x: Ctx, cx: number, cy: number, r: number, t: number, c: Palette, rays: boolean): void {
  x.fillStyle = c.orange;
  disc(x, cx, cy, r);
  if (!rays) return;
  x.strokeStyle = c.orange;
  x.lineWidth = Math.max(2.5, r * 0.08);
  x.lineCap = 'butt';
  x.beginPath();
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2 + t * 0.06;
    const far = r * (i % 2 ? 1.36 : 1.56) + Math.sin(t * 1.4 + i * 1.9) * r * 0.05;
    x.moveTo(cx + Math.cos(a) * r * 1.16, cy + Math.sin(a) * r * 1.16);
    x.lineTo(cx + Math.cos(a) * far, cy + Math.sin(a) * far);
  }
  x.stroke();
}

/** What is left of the day along the horizon, in flat rings. */
function glow(x: Ctx, cx: number, horizon: number, w: number, c: Palette, strength: number, weather: WeatherCondition | null): void {
  const dull = weather === 'clear' || weather === null || weather === 'cloudy' ? 1 : 0.4;
  x.save();
  x.beginPath();
  x.rect(0, 0, w, horizon);
  x.clip();
  x.fillStyle = c.orange;
  for (let i = 4; i >= 1; i--) {
    x.globalAlpha = 0.17 * clamp(strength) * dull;
    disc(x, cx, horizon + 40, (i * Math.min(w, 1500)) / 11);
  }
  x.restore();
}

function stars(x: Ctx, w: number, horizon: number, t: number, m: Moment, c: Palette): void {
  const n = m.small ? 80 : 190;
  x.fillStyle = c.cream;
  for (let i = 0; i < n; i++) {
    const big = noise(i, 32) > 0.93;
    x.globalAlpha = (0.25 + 0.65 * noise(i, 33)) * (0.62 + 0.38 * Math.sin(t * (0.7 + noise(i, 34) * 1.6) + i));
    const [X, Y] = [noise(i, 30) * w, noise(i, 31) ** 1.2 * horizon * 0.9];
    const r = big ? 2.4 : 0.8 + noise(i, 35) * 0.8;
    if (big) shape(x, [X, Y - r * 3, X + r * 0.6, Y - r * 0.6, X + r * 3, Y, X + r * 0.6, Y + r * 0.6, X, Y + r * 3, X - r * 0.6, Y + r * 0.6, X - r * 3, Y, X - r * 0.6, Y - r * 0.6]);
    else disc(x, X, Y, r);
  }
  x.globalAlpha = 1;
  // One falls about every eleven seconds.
  const lap = t % 11;
  if (m.still || lap > 0.9) return;
  const k = Math.floor(t / 11);
  const q = lap / 0.9;
  const [X, Y] = [w * (0.2 + noise(k, 36) * 0.5) + q * 260, horizon * (0.08 + noise(k, 37) * 0.2) + q * 110];
  x.strokeStyle = c.cream;
  x.lineWidth = 2;
  x.globalAlpha = Math.sin(q * Math.PI);
  x.beginPath();
  x.moveTo(X, Y);
  x.lineTo(X - 90, Y - 38);
  x.stroke();
  x.globalAlpha = 1;
}

/** A few birds going over, on a day fit for it. */
function birds(x: Ctx, w: number, horizon: number, t: number, m: Moment, d: SkyData, c: Palette): void {
  const n = m.small ? 5 : 9;
  const way = eastward(d.from) < 0 ? -1 : 1;
  const lap = (t * 0.021 + 0.55) % 1;
  x.strokeStyle = c.ink;
  x.lineCap = 'round';
  x.lineWidth = m.small ? 1.8 : 2.6;
  // They go behind the words, and are only seen where there are none.
  const lead = (way > 0 ? lap : 1 - lap) * (w + 500) - 250;
  const seen = clamp((clearOf(lead - way * 60, horizon - (m.small ? 215 : 300), w, horizon, m.small) - 0.3) / 0.6);
  if (!seen) return;
  x.globalAlpha = seen;
  x.beginPath();
  for (let i = 0; i < n; i++) {
    const side = i % 2 ? 1 : -1;
    const back = Math.ceil(i / 2);
    const X = lead - way * back * (m.small ? 17 : 27) + Math.sin(t * 0.6 + i) * 4;
    const Y = horizon - (m.small ? 246 : 300) - Math.sin(lap * Math.PI) * 26 + side * back * (m.small ? 7 : 11) + Math.sin(t * 0.9 + i * 2) * 3;
    const s = m.small ? 6 : 9.5;
    const flap = Math.sin(t * 7 + i * 1.3) * s * 0.55;
    x.moveTo(X - s, Y - flap);
    x.quadraticCurveTo(X - s * 0.4, Y - s * 0.25 - flap * 0.3, X, Y);
    x.quadraticCurveTo(X + s * 0.4, Y - s * 0.25 - flap * 0.3, X + s, Y - flap);
  }
  x.stroke();
  x.globalAlpha = 1;
}

function clouds(x: Ctx, w: number, lay: SkyLay, d: SkyData, t: number, c: Palette, light: Light): void {
  const dark = d.weather === 'thunderstorm' || light === 'night';
  const push = eastward(d.from) * (4 + Math.min(60, d.wind) * 0.9);
  const lid = d.weather === 'rain' || d.weather === 'thunderstorm' || d.weather === 'snow';
  if (lid) {
    // A low lid with a wavy hem, over the whole width.
    x.fillStyle = cloudColour(c, dark, light, 0.2);
    x.beginPath();
    x.moveTo(0, 0);
    const hem = 34;
    for (let k = 0; k <= 40; k++) x.lineTo((k / 40) * w, hem + Math.sin((k / 40) * w * 0.011 - t * 0.012 * push) * 13 + Math.sin(k * 0.9) * 6);
    x.lineTo(w, 0);
    x.fill();
  }
  for (const cloud of lay.clouds) {
    const room = w + cloud.w * 2;
    const X = ((((cloud.from * room + t * push * cloud.speed) % room) + room) % room) - cloud.w;
    x.fillStyle = cloudColour(c, dark, light, cloud.depth);
    x.beginPath();
    for (const p of cloud.puffs) {
      x.moveTo(X + p.x + p.r, cloud.y + p.y);
      x.arc(X + p.x, cloud.y + p.y, p.r, 0, Math.PI * 2);
    }
    x.roundRect(X, cloud.y - cloud.w * 0.11, cloud.w, cloud.w * 0.11, cloud.w * 0.055);
    x.fill();
  }
}
/**
 * How much of the weather is let through at a point: a little behind the
 * words, all of it beside them and under them, and a soft edge between. The
 * words end where the poster's padding begins (WeatherWindow.svelte).
 */
export function clearOf(X: number, y: number, w: number, horizon: number, small: boolean): number {
  const beside = small ? 0 : clamp((X / w - (w <= 1100 ? 0.78 : 0.66)) / 0.09);
  const under = clamp((y - horizon + (small ? 290 : 160)) / 80);
  return lerp(0.14, 1, Math.max(beside, under));
}

const cloudColour = (c: Palette, dark: boolean, light: Light, depth: number): string =>
  light === 'night' ? mix(c.ground, c.pale, 0.1 + depth * 0.13) : dark ? mix(c.ground, c.ink, 0.2 + depth * 0.3) : light === 'twilight' ? mix(c.ground, c.pale, 0.08 + depth * 0.1) : mix(c.ground, c.paper, 0.4 + depth * 0.4);

function rain(x: Ctx, w: number, horizon: number, m: Moment, d: SkyData, c: Palette, light: Light): void {
  const n = (m.small ? 150 : 230) * (d.weather === 'thunderstorm' ? 1.5 : 1);
  const lean = leanOf(d.wind, d.from);
  const over = Math.abs(lean) * horizon;
  x.strokeStyle = light === 'day' && d.weather === 'rain' ? c.deep : c.pale;
  x.lineCap = 'butt';
  // Three sizes of drop, each in five strengths, so that it is fifteen strokes and not hundreds.
  const FAINT = 5;
  for (let b = 0; b < 3; b++) {
    x.lineWidth = 1.4 + b * 1.1;
    const long = 22 + b * 20;
    const fall = horizon + long;
    const lines: number[][] = Array.from({ length: FAINT }, () => []);
    for (let i = b; i < n; i += 3) {
      const y = (noise(i, 41) * fall + (m.still ? 0 : m.t * (430 + b * 210))) % fall;
      const X = noise(i, 40) * (w + over) - (lean > 0 ? over : 0) + y * lean;
      lines[Math.round(clearOf(X, y - long / 2, w, horizon, m.small) * (FAINT - 1))].push(X, y);
    }
    lines.forEach((at, k) => {
      x.globalAlpha = (0.24 + b * 0.15) * Math.max(0.14, k / (FAINT - 1));
      x.beginPath();
      for (let i = 0; i < at.length; i += 2) {
        x.moveTo(at[i], at[i + 1]);
        x.lineTo(at[i] - long * lean, at[i + 1] - long);
      }
      x.stroke();
    });
  }
  x.globalAlpha = 1;
}

function snow(x: Ctx, w: number, horizon: number, m: Moment, d: SkyData, c: Palette): void {
  const n = m.small ? 90 : 210;
  // Snow comes down at about a metre a second, so the wind has far more say in where it lands.
  const lean = clamp(leanOf(d.wind, d.from, 1.4), -1.1, 1.1);
  x.fillStyle = c.paper;
  for (let i = 0; i < n; i++) {
    const near = noise(i, 45);
    const y = (noise(i, 41) * horizon + (m.still ? 0 : m.t * (26 + near * 62))) % horizon;
    const span = w + 60;
    const X = ((((noise(i, 40) * span + y * lean + Math.sin(m.t * 0.9 + i) * 12) % span) + span) % span) - 30;
    x.globalAlpha = (0.55 + near * 0.45) * Math.max(0.3, clearOf(X, y, w, horizon, m.small));
    disc(x, X, y, 1.3 + near * 3.6);
  }
  x.globalAlpha = 1;
}

/** One stroke every eight seconds or so, and no flash across the whole sky: that hurts some people. */
function bolt(x: Ctx, w: number, horizon: number, m: Moment, c: Palette): void {
  const EVERY = 8;
  const k = Math.floor(m.t / EVERY);
  const age = m.still ? 0.12 : (m.t % EVERY) - 1.5;
  if (age < 0 || age > 0.9) return;
  let [X, Y] = [w * (m.still ? 0.8 : 0.5 + noise(k, 50) * 0.42), 40];
  const down = horizon - 90;
  const pts: [number, number][] = [[X, Y]];
  for (let i = 1; i <= 7; i++) {
    X += (noise(k * 13 + i, 51) - 0.5) * 120;
    Y = 40 + ((down - 40) * i) / 7;
    pts.push([X, Y]);
  }
  x.globalAlpha = 1 - easeOut((age - 0.25) / 0.65);
  x.strokeStyle = c.orange;
  x.lineJoin = 'miter';
  x.lineWidth = 7;
  x.beginPath();
  pts.forEach(([a, b]) => x.lineTo(a, b));
  x.stroke();
  x.lineWidth = 3;
  x.beginPath();
  x.moveTo(...pts[3]);
  x.lineTo(pts[3][0] + 70, pts[3][1] + 60);
  x.lineTo(pts[3][0] + 60, pts[3][1] + 130);
  x.stroke();
  x.globalAlpha = 1;
}

function fog(x: Ctx, w: number, horizon: number, t: number, c: Palette, light: Light): void {
  x.fillStyle = light === 'day' ? mix(c.ground, c.paper, 0.6) : mix(c.ground, c.pale, 0.42);
  for (let i = 0; i < 7; i++) {
    const y = horizon - 250 + i * 40;
    x.globalAlpha = 0.2 + i * 0.055;
    x.beginPath();
    x.moveTo(0, y + 60);
    for (let k = 0; k <= 30; k++) x.lineTo((k / 30) * w, y + Math.sin((k / 30) * w * 0.006 + t * (i % 2 ? 0.22 : -0.17) + i * 2) * 13);
    x.lineTo(w, Math.min(horizon, y + 60));
    x.fill();
    x.fillRect(0, y + 60, w, Math.max(0, horizon - y - 60));
  }
  x.globalAlpha = 1;
}

/** In the cut out of here the town goes into the ground, a house at a time, while the road goes over it (./cuts/window). */
const UNDER = { from: 0.12, to: 0.44, each: 0.09 } as const;
const sunk = (p: House, out: number): number => {
  const starts = lerp(UNDER.from, UNDER.to - UNDER.each, noise(p.x, 66));
  return smooth(span(out, starts, starts + UNDER.each));
};

function roofs(x: Ctx, lay: SkyLay, horizon: number, d: SkyData, t: number, c: Palette, light: Light, out: number): void {
  const { z } = lay;
  const white = d.weather === 'snow';
  for (const p of lay.houses) {
    const down = sunk(p, out);
    if (down >= 1) continue;
    const top = horizon - p.h + down * (p.h + p.roof * 1.25 + 16 * z);
    const wall = p.back ? mix(c.ink, c.ground, light === 'day' ? 0.42 : 0.3) : c.ink;
    x.fillStyle = wall;
    x.fillRect(p.x, top, p.w + 0.5, p.h + 1);
    const cx = p.x + p.w * p.chimney;
    x.fillRect(cx, top - p.roof - 11 * z, 11 * z, p.roof + 12 * z);
    const roof = p.gable ? [p.x - 3, top + 1, p.x + p.w / 2, top - p.roof * 1.25, p.x + p.w + 3, top + 1] : [p.x - 3, top + 1, p.x + 9 * z, top - p.roof, p.x + p.w - 9 * z, top - p.roof, p.x + p.w + 3, top + 1];
    shape(x, roof);
    if (white) {
      x.strokeStyle = c.paper;
      x.lineWidth = 5 * z;
      x.lineJoin = 'round';
      x.beginPath();
      for (let i = 0; i + 1 < roof.length; i += 2) x.lineTo(roof[i], roof[i + 1] - 2);
      x.stroke();
      x.fillStyle = c.paper;
      x.fillRect(cx - 1, top - p.roof - 14 * z, 13 * z, 4 * z);
    }
    // Smoke goes where the wind takes it. Any house's: none of these is anyone's.
    if (!p.back && !down && noise(p.w, 60) > 0.66) {
      x.fillStyle = light === 'day' ? c.paper : c.pale;
      const lean = leanOf(d.wind, d.from, 3);
      for (let k = 0; k < 5; k++) {
        const q = (t * 0.16 + k / 5 + noise(p.w, 61)) % 1;
        x.globalAlpha = 0.34 * (1 - q) * Math.min(1, q * 6);
        disc(x, cx + 5 * z + q * 70 * z * lean + Math.sin(q * 7 + k) * 5, top - p.roof - 14 * z - q * 62 * z, (3 + q * 11) * z);
      }
      x.globalAlpha = 1;
    }
    const unlit = mix(wall, c.ground, light === 'day' ? 0.32 : 0.16);
    for (const w of p.panes) {
      // By night about half are lit, and now and then one goes on or off.
      const on = noise(w.id + Math.floor(t / 14 + noise(w.id, 62)) * 17, 63) < (light === 'day' ? 0 : p.back ? 0.34 : 0.5);
      x.fillStyle = on ? (noise(w.id, 64) < 0.75 ? c.orange : c.cream) : unlit;
      x.fillRect(p.x + w.x, top + w.y, 8 * z, 11 * z);
    }
  }
}

/** Three cups on a mast, turning as fast as they would in that wind: once for every five metres of it. */
function vane(x: Ctx, lay: SkyLay, horizon: number, d: SkyData, t: number, c: Palette, light: Light, r: number): void {
  if (d.weather === null) return;
  const { mast } = lay;
  const z = r / 30;
  const ink = light === 'day' ? c.ink : c.cream;
  x.strokeStyle = ink;
  x.lineWidth = Math.min(5, 3 * z);
  x.beginPath();
  x.moveTo(mast.x, mast.y);
  x.lineTo(mast.x, horizon - 20);
  x.stroke();
  const turn = ((t * d.wind) / 3.6 / 5) * Math.PI * 2;
  const cups = [0, 1, 2].map((k) => ({ cos: Math.cos(turn + (k * Math.PI * 2) / 3), sin: Math.sin(turn + (k * Math.PI * 2) / 3) })).sort((a, b) => a.sin - b.sin);
  for (const k of cups) {
    const [X, Y] = [mast.x + k.cos * r, mast.y + k.sin * r * 0.24];
    x.beginPath();
    x.moveTo(mast.x, mast.y);
    x.lineTo(X, Y);
    x.stroke();
    x.fillStyle = k.sin > 0 ? c.orange : ink;
    disc(x, X, Y, (6 + 2 * bump(k.sin - 1, 1)) * z);
  }
  x.fillStyle = ink;
  disc(x, mast.x, mast.y, 4.5 * z);
}

/** With the sun up there is nothing under the ground worth cutting it open for: a road, its lamps, and the odd bus. */
function road(x: Ctx, w: number, horizon: number, h: number, t: number, c: Palette, light: Light, small: boolean): void {
  const deep = h - horizon;
  const kerb = horizon + deep * 0.3;
  x.fillStyle = mix(c.ink, c.pale, 0.24);
  x.fillRect(0, horizon, w, deep * 0.3);
  x.fillStyle = c.cream;
  x.globalAlpha = 0.6;
  for (let X = 10; X < w; X += 46) x.fillRect(X, horizon + deep * 0.68, 22, 2.5);
  x.globalAlpha = 1;
  const step = small ? 130 : 240;
  for (let X = step * 0.5; X < w; X += step) {
    const top = horizon - (small ? 30 : 44);
    x.fillStyle = c.ink;
    x.fillRect(X, top, 3.5, kerb - top);
    x.fillRect(X, top, 18, 3.5);
    x.fillStyle = light === 'day' ? mix(c.ink, c.cream, 0.5) : c.orange;
    x.fillRect(X + 9, top + 3.5, 10, 5);
  }
  // Every half a minute or so, going the other way each time.
  const LAP = 26;
  const go = (t + 9) % LAP;
  const way = Math.floor((t + 9) / LAP) % 2 ? -1 : 1;
  const long = small ? 78 : 112;
  const tall = long * 0.36;
  const at = -long + (go / 17) * (w + long * 2);
  if (go > 17) return;
  const X = way > 0 ? at : w - at - long;
  const foot = horizon + deep * (way > 0 ? 0.94 : 0.58);
  x.fillStyle = c.orange;
  x.beginPath();
  x.roundRect(X, foot - tall - 5, long, tall, 5);
  x.fill();
  x.fillStyle = c.paper;
  for (let i = 0; i < 6; i++) x.fillRect(X + 7 + (i * (long - 12)) / 6, foot - tall + 1, (long - 12) / 6 - 4, tall * 0.4);
  x.fillStyle = mix(c.ink, c.cream, 0.7);
  for (const wheel of [0.2, 0.8]) disc(x, X + long * wheel, foot - 5, long * 0.062);
}

/** Each layer of ground has its own marking, as on an old map. */
function strata(x: Ctx, i: number, w: number, y: number, next: number, c: Palette): void {
  x.save();
  x.beginPath();
  x.rect(0, y, w, next - y);
  x.clip();
  x.strokeStyle = c.cream;
  x.fillStyle = c.cream;
  x.globalAlpha = 0.13;
  x.lineWidth = 1.2;
  if (i === 0) {
    x.beginPath();
    for (let X = -80; X < w + 10; X += 11) {
      x.moveTo(X, next);
      x.lineTo(X + 40, y);
    }
    x.stroke();
  } else if (i === 1) {
    for (let r = 0, Y = y + 9; Y < next && r < 60; Y += 11, r++) for (let X = (r % 2) * 11; X < w; X += 22) x.fillRect(X, Y, 9, 1.4);
  } else if (i === 2) {
    for (let k = 0; k < w * 0.35; k++) x.fillRect(noise(k, 70) * w, y + noise(k, 71) * (next - y), 1.8, 1.8);
  }
  x.restore();
}
