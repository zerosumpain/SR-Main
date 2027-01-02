// The rambler's body: a small skeleton, drawn as flat planes every frame.
// A pose is a handful of joint angles, so limbs bend at real knees and elbows
// and hands reach exactly where the climbing code expects. Three views: side
// on while he goes about, front on when his face is the point, and from
// behind on a rope. Pure: no DOM, no canvas — this lists the shapes, and
// `paint.ts` puts them on a canvas at whatever size.
//
// Coordinates are art units with the origin at the feet; +y is down. In the
// side view +x is the way he faces; in the front view +x is the viewer's
// right. Angles are degrees with 0 pointing down. Side view: 90 points
// forward, 180 up. Front view: positive points away from his middle.

import { C } from '$lib/jkai-head/face';
import type { Face } from './heads';

export type { Face } from './heads';

export type Mode =
  | 'idle'
  | 'look'
  | 'walk'
  | 'run'
  | 'lookout'
  | 'stargaze'
  | 'study'
  | 'think'
  | 'sleep'
  | 'nap'
  | 'skip'
  | 'pushup'
  | 'fall'
  | 'hop'
  | 'land'
  | 'wave'
  | 'jump'
  | 'wall'
  | 'mantle'
  | 'aim'
  | 'rope'
  | 'dig'
  | 'plant'
  | 'roll'
  | 'tv'
  | 'sofa'
  | 'tea'
  | 'eat'
  | 'meditate'
  | 'cycle'
  | 'puddle'
  | 'fan'
  | 'yawn'
  | 'stressed'
  | 'anxious'
  | 'mad'
  | 'surprised'
  | 'fidget'
  | 'shiver'
  | 'celebrate'
  | 'umbrella'
  | 'point'
  | 'phone'
  | 'clap'
  | 'flex'
  | 'pulse'
  // The valley's work, after JKai in Wildmind: chop, forage, light a fire and
  // sit by it, fish, write up the project list, watch a rabbit.
  | 'chop'
  | 'pick'
  | 'kindle'
  | 'warm'
  | 'fish'
  | 'reel'
  | 'notes'
  | 'crouch'
  | 'drink'
  // Tricks.
  | 'flip'
  | 'handstand'
  | 'juggle'
  | 'skim';

export type View = 'side' | 'front' | 'back';

/** Modes drawn front on once he has settled into them. */
export const FRONT_MODES: readonly Mode[] = ['idle', 'look', 'think', 'yawn', 'meditate', 'wave', 'stressed', 'anxious', 'mad', 'surprised', 'fidget', 'shiver', 'celebrate', 'fan', 'clap', 'flex', 'pulse', 'juggle'];

export interface Build {
  thigh: number;
  shin: number;
  torso: number;
  upper: number;
  fore: number;
}

export type Pixel = [x: number, y: number, colour: string];

type Pair = [number, number];

/** One shape of him, in art units: a line `w` wide, a plane, or his head with its chin at (x, y). */
export type Shape =
  | { k: 'line'; at: Pair[]; w: number; c: string }
  | { k: 'plane'; at: Pair[]; c: string }
  | { k: 'head'; x: number; y: number; view: View; face: Face; look: number; turn: number; tip: Pair };

export interface Figure {
  /** Back to front, before he is turned, lifted and mirrored by the next four. */
  shapes: Shape[];
  dir: 1 | -1;
  rot: number;
  dx: number;
  dy: number;
  /** The near hand (side) or his right hand (front), where held things go. */
  hand: [number, number];
  /** Centre of the head, for bubbles and Zs. */
  head: [number, number];
  /** Top middle of the head, where accents sit. */
  crown: [number, number];
  /** The room he takes up (negative y: above the feet). */
  box: { x1: number; x2: number; y1: number; y2: number };
  /** Topmost point. */
  top: number;
}

/** About 39 units standing. */
export const BUILD: Build = { thigh: 7, shin: 6, torso: 11, upper: 5, fore: 5 };

/** His clothes: the shirt and neckerchief the head in the corner wears, and what is below them. */
export const PALETTE = {
  skin: C.skin, skinD: C.shade,
  shirt: C.shirt, shirtD: C.shirtD, shirtL: '#e27a34', collar: C.collar,
  scarf: C.scarf, scarfD: C.scarfD,
  legs: '#41557f', legsD: '#2c3a5c',
  shoe: '#2a2420', sole: '#8c7b6c',
} as const;

/** Art units to one of the head drawing's own, and the head's height in art units. */
export const HEAD_SCALE = 0.21;
const HEAD_TALL = 78 * HEAD_SCALE;

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;
const ease = (k: number) => k * k * (3 - 2 * k);
const mix = (a: number, b: number, k: number) => a + (b - a) * k;


/** What he is holding or using; drawn with the body so it moves with his hands. */
export interface Props {
  book?: boolean;
  /** Which page of the book is showing. */
  page?: number;
  mug?: boolean;
  fork?: boolean;
  spade?: boolean;
  launcher?: boolean;
  /** Skipping-rope angle. */
  skip?: number;
  /** Newspaper over his face (napping). */
  paper?: boolean;
  /** The bike, with the crank angle. */
  bike?: number;
  /** A snowball he is rolling, its radius. */
  ball?: number;
  telescope?: boolean;
  /** A phone held up in front of his face, its screen lit. */
  phone?: boolean;
  /** A hatchet, its handle along the forearm at this angle. */
  axe?: number;
  /** A berry on its way to his mouth. */
  berry?: boolean;
  /** A rod: how far the tip has dipped, 0 to 1, and what is on the line. */
  rod?: number;
  catch?: 'fish' | 'boot';
  /** A notebook on his knee and a pencil going. */
  notebook?: boolean;
  /** A flat stone in his hand, about to go. */
  stone?: boolean;
  /** Three crab apples in the air (front view), the juggle's clock. */
  cones?: number;
}

/**
 * A pose. Limb pairs are [upper, lower] angles. Side view: legA/armA are the
 * near limbs; front view: A is his left (the viewer's left), B his right.
 */
export interface Pose {
  view: View;
  hipY: number;
  lean: number;
  rot: number;
  dx: number;
  dy: number;
  lift: number;
  headDy: number;
  legA: Pair;
  legB: Pair;
  armA: Pair;
  armB: Pair;
  /** Length scales for foreshortened limbs (a leg coming towards you). */
  legAk: number;
  legBk: number;
  armAk: number;
  armBk: number;
  face: Face;
  /** Where his eyes point, -1 left to 1 right (front view). */
  look: number;
  /** Part-way through turning, 0 front to 1 side (front view only). */
  yaw: number;
  /** Rest the lowest pixel on the floor after rotating (push-ups). */
  ground: boolean;
  props: Props;
}

export interface PoseContext {
  /** Distance walked so far in art units; drives the foot-locked gait. */
  dist?: number;
  /** Eyes towards a point, -1 to 1. */
  look?: number;
}

function base(view: View): Pose {
  return {
    view,
    hipY: NaN,
    lean: 0,
    rot: 0,
    dx: 0,
    dy: 0,
    lift: 0,
    headDy: 0,
    legA: view === 'side' ? [3, 0] : [4, 0],
    legB: view === 'side' ? [-3, 0] : [4, 0],
    armA: view === 'side' ? [8, 14] : [8, 4],
    armB: view === 'side' ? [-6, -2] : [8, 4],
    legAk: 1,
    legBk: 1,
    armAk: 1,
    armBk: 1,
    face: 'neutral',
    look: 0,
    yaw: 0,
    ground: false,
    props: {},
  };
}

// ---------------------------------------------------------------- gait

/** Thigh and shin angles that put the foot at (tx, ty) from the hip, knee forward. */
export function ik(tx: number, ty: number, b: Build = BUILD): Pair {
  const l1 = b.thigh;
  const l2 = b.shin;
  let d = Math.hypot(tx, ty);
  const max = l1 + l2 - 0.01;
  if (d > max) {
    tx *= max / d;
    ty *= max / d;
    d = max;
  }
  const at = Math.atan2(tx, ty);
  const knee = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * Math.max(d, 1e-6)))));
  const t1 = at + knee;
  const kx = Math.sin(t1) * l1;
  const ky = Math.cos(t1) * l1;
  return [t1 / DEG, Math.atan2(tx - kx, ty - ky) / DEG];
}

/**
 * Foot-locked gaits. Each foot is planted for `duty` of a cycle and slides back
 * under him by exactly the distance he covers, so it stays put on the floor;
 * the rest of the cycle it swings forward on an arc. The cycle is measured in
 * distance, not time, so whatever speed he moves at the feet never skate.
 */
export const GAITS = {
  walk: { sweep: 12, duty: 0.6, lift: 3, reach: 0.985 },
  run: { sweep: 11, duty: 0.38, lift: 4, reach: 0.985 },
} as const;

/** Body travel per full cycle (two steps). */
export const stride = (kind: keyof typeof GAITS) => {
  const g = GAITS[kind];
  // Stance covers `sweep` in `duty` of the cycle; flight adds the rest at the same speed.
  return g.sweep / g.duty;
};

export interface GaitFrame {
  legs: [Pair, Pair];
  hipY: number;
  lift: number;
  feet: { x: number; y: number; stance: boolean }[];
}

export function gait(kind: keyof typeof GAITS, dist: number, b: Build = BUILD): GaitFrame {
  const g = GAITS[kind];
  const L = b.thigh + b.shin;
  const cycle = dist / stride(kind);
  const feet = [0, 0.5].map((off) => {
    const u = (((cycle + off) % 1) + 1) % 1;
    if (u < g.duty) return { x: g.sweep / 2 - g.sweep * (u / g.duty), y: 0, stance: true, u };
    const s = (u - g.duty) / (1 - g.duty);
    return { x: -g.sweep / 2 + g.sweep * ease(s), y: -g.lift * Math.sin(Math.PI * s), stance: false, u };
  });
  const planted = feet.filter((f) => f.stance);
  const reach = g.reach * L;
  let hipY: number;
  let lift = 0;
  if (planted.length) hipY = Math.min(...planted.map((f) => Math.sqrt(Math.max(0, reach * reach - f.x * f.x))));
  else {
    // Flight: both feet up; the body rises and falls on a short arc.
    hipY = Math.sqrt(reach * reach - (g.sweep / 2) ** 2);
    const flight = (1 - 2 * g.duty) / 2;
    const into = Math.min(...feet.map((f) => (f.u - g.duty + 1) % 1));
    lift = 2 * Math.sin(Math.PI * Math.min(1, into / flight));
  }
  return { legs: [ik(feet[0].x, hipY + feet[0].y, b), ik(feet[1].x, hipY + feet[1].y, b)], hipY, lift, feet };
}

// ---------------------------------------------------------------- poses

const legReach = (b: Build, l: Pair, k = 1) => (b.thigh * Math.cos(l[0] * DEG) + b.shin * Math.cos(l[1] * DEG)) * k;

/** The yawn's arm lift, 0 to 1, over its 4.2 s cycle. */
const yawnUp = (t: number) => {
  const T = t % 4.2;
  return T < 0.6 ? ease(T / 0.6) : T < 2.4 ? 1 : T < 3 ? 1 - ease((T - 2.4) / 0.6) : 0;
};

function sidePose(mode: Mode, t: number, b: Build, ctx: PoseContext): Pose {
  const p = base('side');
  const breath = Math.sin((t * TAU) / 4);
  switch (mode) {
    case 'idle':
    case 'look':
      p.armA = [6 + breath * 3, 14 + breath * 4];
      p.armB = [-4 - breath * 2, 0];
      p.headDy = breath > 0.6 ? -0.6 : 0;
      break;
    case 'walk':
    case 'run': {
      const dist = ctx.dist ?? t * (mode === 'walk' ? 22 : 55);
      const g = gait(mode, dist, b);
      [p.legA, p.legB] = g.legs;
      p.hipY = g.hipY;
      p.lift = g.lift;
      // Arms swing with the opposite leg, the forearm trailing (follow-through).
      const sw = g.feet[1].x / (GAITS[mode].sweep / 2);
      if (mode === 'walk') {
        const lag = Math.sin((dist / stride('walk') + 0.5) * TAU - 0.6);
        p.armA = [24 * sw, 24 * sw + 26 + 8 * lag];
        p.armB = [-24 * sw, -24 * sw + 26 - 8 * lag];
        p.lean = 4;
        p.headDy = g.hipY < (b.thigh + b.shin) * 0.95 ? 0.7 : 0;
      } else {
        // An easy jog: upright, elbows bent to a right angle and tucked in, so
        // the hands pump between hip and chest rather than reaching out.
        p.armA = [-8 + 30 * sw, -8 + 30 * sw + 100];
        p.armB = [-8 - 30 * sw, -8 - 30 * sw + 100];
        p.armAk = 0.85;
        p.armBk = 0.85;
        p.lean = 4;
      }
      break;
    }
    case 'lookout':
    case 'stargaze': {
      // Sat on the top edge, legs dangling over it.
      const w = 16 * Math.sin(t * 3);
      p.hipY = 0;
      p.legA = [88, 6 + w];
      p.legB = [82, 4 - w];
      p.armA = [18, 62];
      p.armB = [12, 52];
      if (mode === 'stargaze') {
        p.armA = [70, 150];
        p.armB = [60, 140];
        p.props.telescope = true;
        p.face = 'happy';
      }
      break;
    }
    case 'study':
      p.hipY = 0;
      p.legA = [88, 2];
      p.legB = [82, -2];
      p.armA = [22, 105];
      p.armB = [12, 98];
      p.props.book = true;
      p.props.page = Math.floor(t / 2.6) % 2;
      p.lean = 6;
      p.face = t % 6 < 0.15 ? 'blink' : 'neutral';
      break;
    case 'point':
      // Showing you something: the near arm out straight towards it, bobbing
      // as if to say "that one".
      p.armA = [74 + 5 * Math.max(0, Math.sin(t * 5)), 80];
      p.armB = [-6, -2];
      p.face = 'happy';
      break;
    case 'phone': {
      // Phone up in front of his face, a thumb going.
      const tap = Math.floor(t * 4) % 3 === 0;
      p.armA = [40, tap ? 132 : 138];
      p.armB = [30, 125];
      p.headDy = 0.6;
      p.props.phone = true;
      p.face = t % 5 < 0.15 ? 'blink' : 'neutral';
      break;
    }
    case 'think':
      p.armA = [20, 165];
      p.armB = [18, 80];
      p.face = 'think';
      break;
    case 'sleep':
    case 'nap':
      p.legA = [0, 6];
      p.legB = [4, 10];
      p.armA = [6, 30];
      p.armB = [-4, 20];
      p.hipY = b.thigh + b.shin;
      p.rot = -90;
      p.dy = -2;
      p.dx = Math.round((b.thigh + b.shin + b.torso + 6) / 2);
      p.face = 'asleep';
      if (mode === 'nap') p.props.paper = true;
      break;
    case 'skip': {
      // Skipping rope: the hop peaks as the rope passes under the feet.
      const a = t * TAU * 1.6;
      p.props.skip = a;
      p.lift = Math.round(3 * Math.max(0, Math.cos(a)));
      p.legA = p.lift ? [28, -22] : [8, -4];
      p.legB = p.lift ? [18, -30] : [2, -8];
      p.armA = [25, 70];
      p.armB = [15, 65];
      p.face = 'strain';
      break;
    }
    case 'pushup': {
      const u = (Math.sin(t * TAU * 0.7) + 1) / 2;
      const bend = 45 * (1 - u);
      const reach = b.upper * Math.cos(bend * DEG) + b.fore * Math.cos(bend * DEG);
      const shoulder = b.thigh + b.shin + b.torso - 2;
      const rot = 90 - Math.asin(Math.min(1, reach / shoulder)) / DEG;
      p.hipY = b.thigh + b.shin;
      p.legA = [0, 0];
      p.legB = [0, 0];
      p.rot = rot;
      p.armA = [rot - bend, rot + bend];
      p.armB = [rot - bend, rot + bend];
      p.ground = true;
      p.face = 'strain';
      break;
    }
    case 'fall':
      p.legA = [18, -8];
      p.legB = [-12, -30];
      p.armA = [155, 175];
      p.armB = [-150, -172];
      p.hipY = b.thigh + b.shin;
      p.face = 'surprised';
      break;
    case 'hop':
      p.legA = [62, -10];
      p.legB = [12, -42];
      p.armA = [140, 165];
      p.armB = [-40, -10];
      p.hipY = b.thigh + b.shin - 1;
      break;
    case 'land':
      // Squash: knees deep, arms forward for balance.
      p.legA = [60, -60];
      p.legB = [50, -65];
      p.armA = [50, 85];
      p.armB = [40, 75];
      p.lean = 22;
      break;
    case 'wave':
      p.armA = [160, 150 + 26 * Math.sin(t * 12)];
      p.armB = [-5, -2];
      p.face = 'happy';
      break;
    case 'jump':
      // In the air: stretched at take-off, tucked by the top.
      p.legA = [70, -20];
      p.legB = [50, -40];
      p.armA = [150, 160];
      p.armB = [135, 150];
      p.lean = 8;
      p.hipY = b.thigh + b.shin - 2;
      p.face = 'happy';
      break;
    case 'wall': {
      // Facing the wall: hands reaching up it in turn, knees up, feet on it.
      const s = Math.sin(t * TAU * 1.3);
      p.armA = [148 + 18 * s, 170];
      p.armB = [148 - 18 * s, 170];
      p.legA = [62 + 22 * s, -25];
      p.legB = [62 - 22 * s, -25];
      p.lean = 10;
      p.hipY = b.thigh + b.shin;
      p.face = 'strain';
      break;
    }
    case 'mantle':
      p.armA = [160, 115];
      p.armB = [150, 110];
      p.legA = [80, -15];
      p.legB = [15, -10];
      p.lean = 24;
      p.hipY = b.thigh + b.shin;
      p.face = 'strain';
      break;
    case 'aim':
      // Launcher held straight up, sighting along it.
      p.armA = [176, 178];
      p.armB = [20, 70];
      p.props.launcher = true;
      p.face = 'think';
      break;
    case 'dig': {
      const s = Math.sin(t * TAU * 0.8);
      p.lean = 18 + 10 * s;
      p.armA = [55 + 15 * s, 25 + 15 * s];
      p.armB = [45 + 15 * s, 15 + 15 * s];
      p.legA = [20, 0];
      p.legB = [-8, 0];
      p.props.spade = true;
      p.face = 'strain';
      break;
    }
    case 'roll': {
      // Bent over, pushing a growing snowball along.
      p.lean = 40;
      p.armA = [80, 85];
      p.armB = [70, 80];
      p.legA = [15 + 10 * Math.sin(t * 4), 0];
      p.legB = [-15 - 10 * Math.sin(t * 4), -10];
      p.props.ball = Math.min(6, 2 + t * 0.6);
      p.face = 'strain';
      break;
    }
    case 'plant':
      p.hipY = b.thigh;
      p.legA = [75, 0];
      p.legB = [-20, -90];
      p.armA = [40, 15 + 12 * Math.sin(t * 6)];
      p.armB = [30, 10];
      p.lean = 30;
      p.face = 'happy';
      break;
    case 'tv':
      p.hipY = 0;
      p.legA = [88, 2];
      p.legB = [82, -2];
      p.armA = [40, t % 5 < 0.3 ? 100 : 80];
      p.armB = [15, 50];
      p.face = t % 4 < 0.15 ? 'blink' : 'neutral';
      break;
    case 'sofa':
      p.hipY = 0;
      p.lean = -18;
      p.legA = [85, 80];
      p.legB = [80, 75];
      p.armA = [175, -60];
      p.armB = [170, -55];
      p.face = t % 6 < 2 ? 'calm' : 'happy';
      break;
    case 'tea': {
      const sip = t % 4 < 1.2;
      p.hipY = 0;
      p.legA = [86, 4];
      p.legB = [82, 0];
      p.armA = sip ? [30, 150] : [25, 95];
      p.armB = [12, 70];
      p.props.mug = true;
      p.face = sip ? 'calm' : 'happy';
      break;
    }
    case 'eat': {
      const bite = t % 2.2 < 0.6;
      p.hipY = 0;
      p.legA = [86, 4];
      p.legB = [82, 0];
      p.armA = bite ? [35, 155] : [40, 95];
      p.armB = [30, 85];
      p.lean = 6;
      p.props.fork = true;
      p.face = bite ? 'calm' : 'happy';
      break;
    }
    case 'meditate':
      p.hipY = 3;
      p.legA = [95, -95];
      p.legB = [85, -80];
      p.armA = [25, 75];
      p.armB = [18, 70];
      p.face = 'calm';
      break;
    case 'cycle': {
      // Saddle over the back wheel, feet on the pedals (solved by IK so they
      // follow the cranks), hands on the bars.
      const crank = ((ctx.dist ?? t * 40) / (TAU * 5)) * TAU;
      const r = 2.2;
      const cx = 1.5;
      const cy = 3.5;
      p.hipY = 15;
      p.lean = 22;
      const hip = 15;
      p.legA = ik(cx + r * Math.sin(crank), hip - (cy + r * Math.cos(crank)), b);
      p.legB = ik(cx + r * Math.sin(crank + Math.PI), hip - (cy + r * Math.cos(crank + Math.PI)), b);
      p.armA = [50, 35];
      p.armB = [45, 30];
      p.props.bike = crank;
      break;
    }
    case 'puddle': {
      // Hops from foot to foot in the puddle, both feet off at the top.
      const T = t % 0.9;
      const k = Math.sin((Math.PI * T) / 0.9);
      p.lift = 5 * k;
      p.legA = [20 * k, -30 * k];
      p.legB = [30 * k, -45 * k];
      p.armA = [60 + 60 * k, 90];
      p.armB = [50 + 50 * k, 80];
      p.face = 'happy';
      break;
    }
    case 'chop': {
      // A hatchet up over the shoulder, then down onto the block in front.
      const u = (t % 1.1) / 1.1;
      const a = u < 0.6 ? mix(70, 172, ease(u / 0.6)) : mix(172, 62, ease(Math.min(1, (u - 0.6) / 0.14)));
      p.armA = [a - 12, a];
      p.armB = [a - 18, a - 6];
      p.lean = u < 0.6 ? -4 : 16;
      p.legA = [16, 0];
      p.legB = [-10, 0];
      p.props.axe = a;
      p.face = u > 0.6 && u < 0.85 ? 'strain' : 'neutral';
      break;
    }
    case 'pick': {
      // Into the bush, a berry or two, and now and then one straight in his mouth.
      const T = t % 3;
      const eat = T > 2.3;
      const s = Math.sin(t * 5);
      p.lean = eat ? 2 : 10;
      p.armA = eat ? [28, 158] : [78 + 8 * s, 70 + 10 * s];
      p.armB = eat ? [20, 60] : [64, 40];
      p.props.berry = eat;
      p.face = eat ? 'happy' : 'neutral';
      break;
    }
    case 'kindle': {
      // Squatting at the fire, working a bow drill: the near hand saws back and forth.
      const s = Math.sin(t * 14);
      p.hipY = b.thigh - 1;
      p.legA = [100, -10];
      p.legB = [-16, -95];
      p.lean = 32;
      p.armA = [62 + 14 * s, 20 + 14 * s];
      p.armB = [48, 10];
      p.face = 'strain';
      break;
    }
    case 'warm':
      // Sat on a log by the fire, hands out to it.
      p.hipY = 0;
      p.legA = [86, 4];
      p.legB = [80, 0];
      p.armA = [66 + 3 * Math.sin(t * 2.2), 92];
      p.armB = [58, 86];
      p.lean = 6;
      p.face = t % 5 < 0.15 ? 'blink' : 'calm';
      break;
    case 'fish':
    case 'reel': {
      // Rod out over the water; a bite dips the tip, then he heaves it in.
      const reel = mode === 'reel';
      p.armA = reel ? [128 + 8 * Math.sin(t * 9), 150] : [52, 112];
      p.armB = reel ? [118, 140] : [40, 100];
      p.lean = reel ? -10 : 2;
      p.legA = [10, 0];
      p.legB = [-8, 0];
      p.props.rod = reel ? 0 : Math.max(0, Math.sin(t * 1.3)) ** 6;
      p.face = reel ? 'happy' : t % 6 < 0.15 ? 'blink' : 'neutral';
      break;
    }
    case 'notes': {
      // Sat with the notebook on his knee: the project list, a line at a time.
      const look = t % 7 > 5.6;
      p.hipY = 0;
      p.legA = [86, 4];
      p.legB = [80, 0];
      p.armA = [34, look ? 100 : 96 + 8 * Math.sin(t * 9)];
      p.armB = [18, 92];
      p.lean = look ? 0 : 12;
      p.headDy = look ? 0 : 0.6;
      p.props.notebook = true;
      p.face = look ? 'think' : 'neutral';
      break;
    }
    case 'crouch':
      // Down low and very still, watching something small.
      p.legA = [104, -6];
      p.legB = [94, -16];
      p.lean = 24;
      p.armA = [62, 40];
      p.armB = [56, 36];
      p.face = t % 4 < 0.15 ? 'blink' : 'think';
      break;
    case 'drink':
      // Kneeling at the water, a handful at a time.
      p.hipY = b.thigh;
      p.legA = [75, 0];
      p.legB = [-20, -90];
      p.lean = t % 2.4 < 1.2 ? 40 : 18;
      p.armA = t % 2.4 < 1.2 ? [70, 40] : [30, 150];
      p.armB = [40, 20];
      p.face = t % 2.4 < 1.2 ? 'neutral' : 'calm';
      break;
    case 'flip': {
      // A standing backflip: crouch, up and over, land in a squash.
      const T = t % 1.7;
      if (T < 0.3) {
        p.legA = [60, -60];
        p.legB = [50, -65];
        p.armA = [-30, -10];
        p.armB = [-40, -20];
        p.lean = 18;
        p.face = 'think';
      } else if (T < 1.15) {
        const k = (T - 0.3) / 0.85;
        p.rot = -360 * ease(k);
        const h = 16;
        p.dx = -h * Math.sin(p.rot * DEG);
        p.dy = -h + h * Math.cos(p.rot * DEG);
        p.lift = 14 * Math.sin(Math.PI * k);
        p.legA = [110, -20];
        p.legB = [100, -30];
        p.armA = [160, 170];
        p.armB = [150, 165];
        p.face = 'happy';
      } else {
        const k = Math.min(1, (T - 1.15) / 0.2);
        p.legA = [mix(60, 4, k), mix(-60, 0, k)];
        p.legB = [mix(50, -4, k), mix(-65, 0, k)];
        p.armA = [mix(50, 168, k), 176];
        p.armB = [mix(40, 150, k), 170];
        p.lean = mix(22, 0, k);
        p.face = 'happy';
      }
      break;
    }
    case 'handstand': {
      // Up on his hands, legs wobbling for balance, the shirt doing its best.
      const s = Math.sin(t * 2.4);
      p.rot = 180 + 7 * s;
      p.ground = true;
      p.armA = [178, 178];
      p.armB = [176, 176];
      p.armAk = 1.45;
      p.armBk = 1.45;
      p.headDy = 3;
      p.legA = [10 + 14 * s, 6];
      p.legB = [-12 + 14 * s, -8];
      p.face = 'strain';
      break;
    }
    case 'skim': {
      // Side-arm, low: wind up, and let the stone go across the water.
      const T = t % 2;
      const go = T > 0.9;
      p.lean = go ? 18 : -6;
      p.legA = go ? [30, -10] : [8, 0];
      p.legB = [-14, 0];
      p.armA = go ? [100, 96] : [-40, -10];
      p.armB = go ? [-30, -20] : [40, 70];
      p.props.stone = !go;
      p.face = go ? 'happy' : 'think';
      break;
    }
    case 'stressed':
    case 'mad': {
      const fast = mode === 'mad' ? 3 : 1.6;
      const a = t * TAU * fast;
      const s = Math.sin(a);
      const c = Math.cos(a);
      p.legA = [18 * s, 18 * s - 40 * Math.max(0, c)];
      p.legB = [-18 * s, -18 * s - 40 * Math.max(0, -c)];
      p.armA = mode === 'mad' ? [30, 40] : [150, -150];
      p.armB = mode === 'mad' ? [20, 30] : [140, -140];
      p.lean = mode === 'mad' ? 12 : 8;
      p.face = mode;
      break;
    }
    case 'anxious':
      p.armA = [20, 100];
      p.armB = [15, 95];
      p.legA = [8, -12 * Math.abs(Math.sin(t * 10))];
      p.legB = [-2, 0];
      p.face = 'stressed';
      break;
    case 'yawn': {
      const up = yawnUp(t);
      p.armA = [mix(8, 172, up), mix(14, 178, up)];
      p.armB = [mix(-6, 160, up), mix(-2, 172, up)];
      p.lean = mix(0, -8, up);
      p.face = up > 0.4 ? 'yawn' : 'tired';
      break;
    }
    case 'surprised':
      p.armA = [60, 150];
      p.armB = [50, 140];
      p.lean = -10;
      p.lift = t < 0.25 ? 3 : 0;
      p.face = 'surprised';
      break;
    case 'celebrate':
      p.armA = [168 + 8 * Math.sin(t * 10), 176];
      p.armB = [10, 30];
      p.lift = Math.max(0, Math.sin(t * 6)) * 2;
      p.face = 'happy';
      break;
    case 'shiver':
      p.armA = [40, 120];
      p.armB = [35, 115];
      p.dx = Math.sin(t * 60) > 0 ? 0.6 : -0.4;
      p.face = 'cold';
      break;
    case 'fidget':
      p.armA = [155, -150 + 12 * Math.sin(t * 14)];
      p.armB = [-5, -2];
      p.face = 'confused';
      break;
    case 'fan':
      p.armA = [120, 160 + 20 * Math.sin(t * 16)];
      p.face = 'hot';
      break;
    case 'umbrella':
    case 'rope':
      break;
  }
  if (Number.isNaN(p.hipY)) p.hipY = Math.max(legReach(b, p.legA), legReach(b, p.legB));
  return p;
}

function frontPose(mode: Mode, t: number, b: Build, ctx: PoseContext): Pose {
  const p = base('front');
  const breath = Math.sin((t * TAU) / 4);
  p.look = ctx.look ?? 0;
  switch (mode) {
    case 'think':
      p.armB = [-40, -175];
      p.armBk = 0.45;
      p.armA = [12, -100];
      p.legA = [5, 0];
      p.legB = [3, 0];
      p.face = 'think';
      break;
    case 'yawn': {
      const up = yawnUp(t);
      p.armA = [mix(8, 150, up), mix(4, 168, up)];
      p.armB = [mix(8, 150, up), mix(4, 168, up)];
      p.lift = up > 0.9 ? 1 : 0;
      p.face = up > 0.4 ? 'yawn' : 'tired';
      break;
    }
    case 'meditate':
      p.hipY = 3;
      p.legA = [78, -100];
      p.legB = [78, -100];
      p.armA = [24, 50];
      p.armB = [24, 50];
      p.headDy = Math.sin((t * TAU) / 6) > 0.5 ? -0.6 : 0;
      p.face = 'calm';
      break;
    case 'wave':
      p.armB = [150, 140 + 26 * Math.sin(t * 12)];
      p.face = 'happy';
      break;
    case 'stressed':
      p.armA = [150, -150];
      p.armB = [150, -150];
      p.dx = Math.sin(t * 50) > 0 ? 0.6 : -0.4;
      p.face = 'stressed';
      break;
    case 'anxious':
      // Arms crossed tight, glancing one way then the other, a foot tapping.
      p.armA = [-15, -100];
      p.armB = [-15, -105];
      p.legBk = 1 - 0.12 * Math.abs(Math.sin(t * 10));
      p.look = Math.floor(t / 1.1) % 2 ? -1 : 1;
      p.face = 'stressed';
      break;
    case 'mad': {
      // Stamping one foot, fists down and shaking.
      const s = Math.max(0, Math.sin((t * TAU) / 0.7));
      p.armA = [16, 8];
      p.armB = [16, 8];
      p.legBk = 1 - 0.28 * s;
      p.dx = Math.sin(t * 40) > 0 ? 0.5 : -0.5;
      p.face = 'mad';
      break;
    }
    case 'surprised':
      p.armA = [55, 155];
      p.armB = [55, 155];
      p.lift = t < 0.25 ? 3 : 0;
      p.face = 'surprised';
      break;
    case 'celebrate':
      p.armB = [168 + 8 * Math.sin(t * 10), 176];
      p.armA = [10, 30];
      p.lift = Math.max(0, Math.sin(t * 6)) * 2;
      p.face = 'happy';
      break;
    case 'shiver':
      p.armB = [-15, -105];
      p.armA = [-15, -100];
      p.dx = Math.sin(t * 60) > 0 ? 0.6 : -0.4;
      p.legA = [2, 0];
      p.legB = [2, 0];
      p.face = 'cold';
      break;
    case 'fidget':
      p.armB = [150, -160 + 14 * Math.sin(t * 14)];
      p.face = 'confused';
      break;
    case 'fan':
      // Flapping a hand at his face.
      p.armB = [-30, -150 + 25 * Math.sin(t * 18)];
      p.armBk = 0.5;
      p.face = 'hot';
      break;
    case 'clap': {
      // Applause: forearms in to meet in front of his chest, three a second.
      const apart = Math.abs(Math.sin(t * 9.5));
      p.armA = [-8, mix(-98, -58, apart)];
      p.armB = [-8, mix(-98, -58, apart)];
      p.lift = apart < 0.2 ? 1 : 0;
      p.face = 'happy';
      break;
    }
    case 'juggle': {
      // Three crab apples, a plain cascade: each hand dips to catch and lifts to throw.
      const a = Math.sin(t * TAU * 1.5);
      p.armA = [12, 62 + 26 * a];
      p.armB = [12, 62 - 26 * a];
      p.props.cones = t;
      p.look = Math.sin(t * TAU * 0.75) * 0.6;
      p.face = 'think';
      break;
    }
    case 'flex': {
      // Both arms up, biceps out, held and squeezed.
      const squeeze = Math.sin(t * 4) > 0 ? 1 : 0;
      p.armA = [92, 172 - squeeze * 14];
      p.armB = [92, 172 - squeeze * 14];
      p.legA = [8, 0];
      p.legB = [8, 0];
      p.face = squeeze ? 'strain' : 'happy';
      break;
    }
    case 'pulse':
      // A hand over his heart, feeling for the beat.
      p.armB = [-22, -128];
      p.armBk = 0.8;
      p.armA = [8 + breath * 2, 4];
      p.face = 'calm';
      break;
    default:
      // Stood looking out at you, breathing.
      p.armA = [8 + breath * 2, 4];
      p.armB = [8 + breath * 2, 4];
      p.headDy = breath > 0.6 ? -0.6 : 0;
      p.face = 'neutral';
  }
  if (Number.isNaN(p.hipY)) p.hipY = Math.max(legReach(b, p.legA, p.legAk), legReach(b, p.legB, p.legBk));
  return p;
}

/** The pose for `mode` at time `t`. Front view falls back to side for modes it does not draw. */
export function pose(mode: Mode, t: number, view: View = 'side', ctx: PoseContext = {}, b: Build = BUILD): Pose {
  if (view === 'back' || mode === 'rope') {
    const p = base('back');
    p.hipY = b.thigh + b.shin;
    // Hand over hand: t drives the alternation.
    const s = Math.sin(t * TAU * 1.4);
    p.armA = [170 + 6 * s, 178];
    p.armB = [170 - 6 * s, 178];
    p.armAk = 0.75 + 0.2 * s;
    p.armBk = 0.75 - 0.2 * s;
    p.legA = [20 + 15 * Math.max(0, s), -20];
    p.legB = [20 + 15 * Math.max(0, -s), -20];
    p.legAk = 1 - 0.25 * Math.max(0, s);
    p.legBk = 1 - 0.25 * Math.max(0, -s);
    return p;
  }
  return view === 'front' && FRONT_MODES.includes(mode) ? frontPose(mode, t, b, ctx) : sidePose(mode, t, b, ctx);
}

const NUMS = ['hipY', 'lean', 'rot', 'dx', 'dy', 'lift', 'headDy', 'legAk', 'legBk', 'armAk', 'armBk', 'look'] as const;
const PAIRS = ['legA', 'legB', 'armA', 'armB'] as const;

/** Ease from one pose into another, k from 0 to 1. Different views do not blend. */
export function blend(a: Pose | null, b: Pose, k: number): Pose {
  if (!a || k >= 1 || a.view !== b.view) return b;
  const o: Pose = { ...b };
  for (const n of NUMS) o[n] = mix(a[n], b[n], k);
  for (const n of PAIRS) o[n] = [mix(a[n][0], b[n][0], k), mix(a[n][1], b[n][1], k)];
  if (k < 0.5) {
    o.face = a.face;
    o.props = a.props;
  }
  return o;
}

// ---------------------------------------------------------------- shapes

function easel() {
  const shapes: Shape[] = [];
  const line = (x0: number, y0: number, x1: number, y1: number, c: string, w = 1) => void shapes.push({ k: 'line', at: [[x0, y0], [x1, y1]], w, c });
  const plane = (c: string, ...at: Pair[]) => void shapes.push({ k: 'plane', at, c });
  /** A unit square, for the small things he carries. */
  const put = (x: number, y: number, c: string) => plane(c, [x - 0.52, y - 0.52], [x + 0.52, y - 0.52], [x + 0.52, y + 0.52], [x - 0.52, y + 0.52]);
  return { shapes, line, plane, put };
}

/** Where every shape ends up once he is turned, set down on his feet and mirrored. */
function finish(shapes: Shape[], p: Pose, rot: number, dy: number, dir: 1 | -1, at: { hand: Pair; head: Pair; crown: Pair }): Figure {
  const cr = Math.cos(rot * DEG);
  const sr = Math.sin(rot * DEG);
  const turn = ([x, y]: Pair): Pair => [x * cr - y * sr + p.dx, x * sr + y * cr + dy];
  const box = { x1: Infinity, x2: -Infinity, y1: Infinity, y2: -Infinity };
  const take = (q: Pair, r: number) => {
    const [x, y] = turn(q);
    box.x1 = Math.min(box.x1, x - r);
    box.x2 = Math.max(box.x2, x + r);
    box.y1 = Math.min(box.y1, y - r);
    box.y2 = Math.max(box.y2, y + r);
  };
  for (const s of shapes) {
    if (s.k === 'head') take([s.x, s.y - HEAD_TALL / 2], HEAD_TALL / 2);
    else for (const q of s.at) take(q, s.k === 'line' ? s.w / 2 : 0);
  }
  const shift = -p.lift - (p.ground ? box.y2 - 0.5 : 0);
  if (dir === -1) [box.x1, box.x2] = [-box.x2, -box.x1];
  box.y1 += shift;
  box.y2 += shift;
  const place = (q: Pair): Pair => {
    const [x, y] = turn(q);
    return [Math.round(x * dir) || 0, Math.round(y + shift) || 0];
  };
  return { shapes, dir, rot, dx: p.dx, dy: dy + shift, hand: place(at.hand), head: place(at.head), crown: place(at.crown), box, top: box.y1 };
}

export interface Extras {
  /** The long tail his neckerchief grows in the cold: its points (side view, art units from the feet), or true for the front view. */
  scarf?: Pair[] | boolean;
  /** Sway of the front scarf tail. */
  scarfSway?: number;
  /** The hair tuft's offset from rest, from its spring. */
  hairTip?: Pair;
  /** Arm angles that hold an umbrella up, whatever else he is doing. */
  umbrella?: boolean;
}

const UMBRELLA_ARM: Pair = [165, 176];
const BIKE = { frame: '#2f8f86', frameD: '#1f655e', tyre: '#1d1916', hub: '#9a948c' };

/** A boot, its ankle at `e`, pointing `way`. */
const boot = (R: ReturnType<typeof easel>, e: Pair, way: number) => {
  R.plane(PALETTE.shoe, [e[0] - 1.8 * way, e[1] - 2], [e[0] + 1.2 * way, e[1] - 2], [e[0] + 3.4 * way, e[1] - 0.6], [e[0] + 3.4 * way, e[1] + 0.5], [e[0] - 1.8 * way, e[1] + 0.5]);
  R.line(e[0] - 1.6 * way, e[1] + 0.25, e[0] + 3.2 * way, e[1] + 0.25, PALETTE.sole, 0.5);
};

function drawSide(p: Pose, dir: 1 | -1, b: Build, ex: Extras): Figure {
  const pal = PALETTE;
  const R = easel();
  const { put, line, plane } = R;
  const vec = (a: number, len: number): Pair => [Math.sin(a * DEG) * len, Math.cos(a * DEG) * len];
  const hip: Pair = [0, -p.hipY];
  const td: Pair = [Math.sin(p.lean * DEG), -Math.cos(p.lean * DEG)];
  const at = (k: number): Pair => [hip[0] + td[0] * k, hip[1] + td[1] * k];
  /** `k` up his back from the hip, `out` in front of it. */
  const on = (k: number, out: number): Pair => [at(k)[0] - td[1] * out, at(k)[1] + td[0] * out];
  const neck = at(b.torso);
  const sh = at(b.torso - 2);
  const limb = (root: Pair, ang: Pair, l1: number, l2: number, c: string, end: string | null, w: number, k = 1): Pair => {
    const [ax, ay] = vec(ang[0], l1 * k);
    const [bx, by] = vec(ang[1], l2 * k);
    const kn: Pair = [root[0] + ax, root[1] + ay];
    const e: Pair = [kn[0] + bx, kn[1] + by];
    if (end === null) boot(R, e, 1);
    else R.shapes.push({ k: 'line', at: [e, [e[0] + bx * 0.16, e[1] + by * 0.16]], w: 2.7, c: end });
    R.shapes.push({ k: 'line', at: [root, kn, end === null ? [e[0], e[1] - 1.6] : e], w, c });
    return e;
  };
  const armA = ex.umbrella ? UMBRELLA_ARM : p.armA;

  // The bike goes behind him.
  if (p.props.bike !== undefined) {
    const wheel = (cx: number) => {
      R.shapes.push({ k: 'line', at: Array.from({ length: 21 }, (_, a): Pair => [cx + 5 * Math.cos((a / 20) * TAU), -5 + 5 * Math.sin((a / 20) * TAU)]), w: 1, c: BIKE.tyre });
      const s = p.props.bike!;
      line(cx, -5, cx + 4 * Math.cos(s), -5 + 4 * Math.sin(s), BIKE.hub);
    };
    wheel(-8);
    wheel(9);
    line(-8, -5, 1.5, -3.5, BIKE.frame, 2);
    line(1.5, -3.5, 7, -12, BIKE.frame, 2);
    line(-8, -5, -3, -13, BIKE.frameD, 2);
    line(-3, -13, 7, -12, BIKE.frame, 2);
    line(7, -12, 9, -5, BIKE.frameD, 2);
    line(7, -12, 9, -16, BIKE.frameD);
    line(8, -16, 11, -16, pal.shoe, 2);
    line(-5, -14, -1, -14, pal.shoe, 2);
  }

  limb(sh, p.armB, b.upper, b.fore, pal.shirtD, pal.skinD, 2.5, p.armBk);
  limb(hip, p.legB, b.thigh, b.shin, pal.legsD, null, 3.4, p.legBk);
  if (Array.isArray(ex.scarf)) R.shapes.push({ k: 'line', at: [[neck[0] - 1.5, neck[1]], ...ex.scarf], w: 2.2, c: pal.scarf });
  plane(pal.legsD, on(-1.4, -2.6), on(-1.4, 2.2), on(1, 2.6), on(1, -2.8));
  plane(pal.shirt, on(0, -2.9), on(0, 2.7), on(b.torso * 0.6, 3.4), on(b.torso, 1.8), on(b.torso + 0.4, -1.6), on(b.torso * 0.75, -3.6));
  plane(pal.shirtD, on(0, -2.9), on(0, -0.8), on(b.torso * 0.7, -1.8), on(b.torso + 0.4, -1.6), on(b.torso * 0.75, -3.6));
  // His chin on the neckerchief.
  const chin = on(b.torso - 0.6 - p.headDy, 0.6);
  plane(pal.scarfD, on(b.torso - 1.4, -2.8), on(b.torso + 1.6, -2.4), on(b.torso + 1.6, 2.6), on(b.torso - 2, 3.4));
  plane(pal.scarf, on(b.torso - 0.6, -1), on(b.torso + 1.6, -0.6), on(b.torso + 1.6, 2.6), on(b.torso - 2, 3.4));
  R.shapes.push({ k: 'head', x: chin[0], y: chin[1], view: 'side', face: p.face, look: p.look, turn: 0, tip: ex.hairTip ?? [0, 0] });
  if (p.props.paper) {
    plane('#efe9dc', [chin[0] + 1, chin[1] - 13], [chin[0] + 7.5, chin[1] - 13], [chin[0] + 7.5, chin[1] - 1], [chin[0] + 1, chin[1] - 1]);
    for (const y of [-11, -8.5, -6, -3.5]) line(chin[0] + 2, chin[1] + y, chin[0] + 6.5, chin[1] + y, '#9a948c', 0.7);
  }
  limb(hip, p.legA, b.thigh, b.shin, pal.legs, null, 3.4, p.legAk);
  const hand = limb(sh, armA, b.upper, b.fore, pal.shirtL, pal.skin, 2.5, p.armAk);
  const pr = p.props;
  if (pr.mug) {
    for (let i = 1; i <= 3; i++) for (let j = -3; j <= -1; j++) put(hand[0] + i, hand[1] + j, pal.collar);
    put(hand[0] + 4, hand[1] - 2, pal.shirt);
  }
  if (pr.fork) {
    line(hand[0] + 1, hand[1], hand[0] + 3, hand[1] - 4, '#9a948c');
  }
  if (pr.spade) {
    line(hand[0], hand[1], hand[0] + 3, 0, '#7a5230', 2);
    for (let i = 2; i <= 5; i++) put(hand[0] + i, 0, '#8c8780');
    put(hand[0] + 3, -1, '#8c8780');
    put(hand[0] + 4, -1, '#8c8780');
  }
  if (pr.launcher) for (let j = 1; j <= 4; j++) {
    put(hand[0], hand[1] - j, '#4a4440');
    put(hand[0] + 1, hand[1] - j, j > 2 ? '#4a4440' : '#6a6460');
  }
  if (pr.phone) {
    for (let j = -5; j <= 0; j++) for (let i = 0; i <= 2; i++) put(hand[0] + i, hand[1] + j - 1, j === -5 || j === 0 || i === 0 ? '#2a2420' : '#9fd3e0');
  }
  if (pr.axe !== undefined) {
    // The handle runs on from the hand along the forearm; the head sits across its end.
    const [ux, uy] = vec(pr.axe, 1);
    const end: Pair = [hand[0] + ux * 6, hand[1] + uy * 6];
    line(hand[0] - ux, hand[1] - uy, end[0], end[1], '#7a5230', 1);
    const [nx, ny] = [uy, -ux];
    for (let i = -1; i <= 2; i++) {
      put(end[0] + nx * i, end[1] + ny * i, '#8c8780');
      put(end[0] + nx * i - ux, end[1] + ny * i - uy, i === 2 ? '#bfbab2' : '#8c8780');
    }
  }
  if (pr.berry) {
    put(hand[0] + 1, hand[1] - 2, '#b0243a');
    put(hand[0] + 2, hand[1] - 2, '#7d1a2a');
  }
  if (pr.rod !== undefined) {
    // A long rod forward and up from his hands; the line drops to the float.
    const tip: Pair = [hand[0] + 14, hand[1] - 9 + 4 * pr.rod];
    line(hand[0] - 2, hand[1] + 1, tip[0], tip[1], '#7a5230');
    if (pr.catch) {
      for (let j = 1; j <= 5; j++) put(tip[0], tip[1] + j, '#d9d2c8');
      if (pr.catch === 'fish') {
        for (let j = 0; j <= 4; j++) put(tip[0], tip[1] + 6 + j, j === 4 ? '#5b8fa8' : '#8fb8c9');
        put(tip[0] - 1, tip[1] + 10, '#5b8fa8');
        put(tip[0] + 1, tip[1] + 10, '#5b8fa8');
        put(tip[0] + 1, tip[1] + 7, '#24170c');
      } else {
        for (let j = 0; j <= 3; j++) put(tip[0], tip[1] + 6 + j, '#3b2a1e');
        put(tip[0] + 1, tip[1] + 9, '#3b2a1e');
        put(tip[0] + 2, tip[1] + 9, '#3b2a1e');
      }
    } else {
      // Down to the floor's water ahead (drawn by the world), plus the float.
      line(tip[0], tip[1], tip[0] + 1, -1, '#d9d2c8');
      put(tip[0] + 1, -2 + Math.round(pr.rod * 2), '#d2402a');
    }
  }
  if (pr.notebook) {
    for (let i = -1; i <= 3; i++) for (let j = 0; j <= 1; j++) put(hand[0] + i, hand[1] + 2 + j, j ? '#e6dccb' : '#f4ecdf');
    put(hand[0] - 1, hand[1] + 2, '#7a2f0a');
    line(hand[0], hand[1] + 1, hand[0] + 1, hand[1] - 2, '#e8b21f');
  }
  if (pr.stone) {
    put(hand[0], hand[1] + 1, '#8c8780');
    put(hand[0] + 1, hand[1] + 1, '#6e6a64');
  }
  if (pr.telescope) {
    line(hand[0] - 2, hand[1] + 1, hand[0] + 6, hand[1] - 5, '#3a5f9a', 2);
    put(hand[0] + 7, hand[1] - 6, '#bfe3e6');
  }
  if (pr.book) {
    const page = pr.page ?? 0;
    for (let i = 0; i <= 3; i++) for (let j = -3; j <= 0; j++) put(hand[0] + i, hand[1] + j, '#7a2f0a');
    for (let j = -2; j <= -1; j++) {
      put(hand[0] + 1, hand[1] + j, page ? '#f4ecdf' : '#e6dccb');
      put(hand[0] + 2, hand[1] + j, page ? '#e6dccb' : '#f4ecdf');
    }
  }
  if (pr.ball) {
    const r = pr.ball;
    const cx = hand[0] + r + 1;
    for (let x = -r; x <= r; x++) for (let y = -r; y <= r; y++) if (x * x + y * y <= r * r) put(cx + x, -r + y, x + y < -r / 2 ? '#ffffff' : '#e3e8ee');
  }
  if (pr.skip !== undefined) {
    // Side on, the rope is a narrow loop from the hands to its far point.
    const cy = -(p.hipY + b.torso) / 2 - 1;
    const ry = (p.hipY + b.torso + 10) / 2 + 1;
    const tip: Pair = [0.5 + 7 * Math.sin(pr.skip), Math.min(p.lift, cy + ry * Math.cos(pr.skip))];
    line(hand[0], hand[1], tip[0], tip[1], '#2a2420');
  }
  return finish(R.shapes, p, p.rot, p.dy, dir, { hand, head: [chin[0], chin[1] - HEAD_TALL * 0.45], crown: [chin[0], chin[1] - HEAD_TALL] });
}

function drawFront(p: Pose, b: Build, ex: Extras): Figure {
  const pal = PALETTE;
  const R = easel();
  const { put, line, plane } = R;
  const back = p.view === 'back';
  const sq = 1 - 0.3 * p.yaw;
  const hipY = -p.hipY;
  const neckY = hipY - b.torso;
  const shY = neckY + 2;
  const limb = (rx: number, ry: number, side: number, ang: Pair, l1: number, l2: number, c: string, end: string | null, w: number, k = 1, k1 = 1): Pair => {
    const kx = rx + side * Math.sin(ang[0] * DEG) * l1 * k * k1;
    const ky = ry + Math.cos(ang[0] * DEG) * l1 * k * k1;
    const ex2 = kx + side * Math.sin(ang[1] * DEG) * l2 * k;
    const ey2 = ky + Math.cos(ang[1] * DEG) * l2 * k;
    if (end !== null) R.shapes.push({ k: 'line', at: [[ex2, ey2], [ex2 + (ex2 - kx) * 0.16, ey2 + (ey2 - ky) * 0.16]], w: 2.7, c: end });
    R.shapes.push({ k: 'line', at: [[rx, ry], [kx, ky], [ex2, end === null ? ey2 - 1.6 : ey2]], w, c });
    // The shoe over the hem, or the trouser leg's round end hides it.
    if (end === null) plane(pal.shoe, [ex2 - 1.6 * side, ey2 - 2], [ex2 + 1.6 * side, ey2 - 2], [ex2 + 2.8 * side, ey2 + 0.5], [ex2 - 1.7 * side, ey2 + 0.5]);
    return [ex2, ey2];
  };
  limb(-2 * sq, hipY, -1, p.legA, b.thigh, b.shin, pal.legs, null, 3.4, p.legAk);
  limb(2 * sq, hipY, 1, p.legB, b.thigh, b.shin, pal.legsD, null, 3.4, p.legBk);
  const hem = 3.7 * sq;
  const wide = 5.2 * sq;
  plane(pal.legsD, [-hem, hipY - 0.8], [hem, hipY - 0.8], [hem, hipY + 1.4], [-hem, hipY + 1.4]);
  plane(pal.shirt, [-hem, hipY], [-wide, neckY + 2], [-2.6 * sq, neckY], [2.6 * sq, neckY], [wide, neckY + 2], [hem, hipY]);
  plane(pal.shirtD, [1.6 * sq, hipY], [2.6 * sq, neckY], [wide, neckY + 2], [hem, hipY]);
  if (!back) {
    plane(pal.collar, [-3 * sq, neckY], [-1 * sq, neckY], [0, neckY + 3.4], [-2.2 * sq, neckY + 3.6]);
    plane(pal.collar, [3 * sq, neckY], [1 * sq, neckY], [0, neckY + 3.4], [2.2 * sq, neckY + 3.6]);
  }
  plane(pal.scarf, [-3.4 * sq, neckY - 1], [3.4 * sq, neckY - 1], [3.8 * sq, neckY + 0.8], [0, neckY + 2.4], [-3.8 * sq, neckY + 0.8]);
  plane(pal.scarfD, [1 * sq, neckY - 1], [3.4 * sq, neckY - 1], [3.8 * sq, neckY + 0.8], [0, neckY + 2.4]);
  if (ex.scarf) R.shapes.push({ k: 'line', at: [[2.2, neckY + 1], [2.4 + (ex.scarfSway ?? 0) / 2, neckY + 4], [2.6 + (ex.scarfSway ?? 0), neckY + 7.5]], w: 2.2, c: pal.scarfD });
  const chinY = neckY + 1 + p.headDy;
  R.shapes.push({ k: 'head', x: 0, y: chinY, view: p.view, face: p.face, look: p.look, turn: p.yaw, tip: ex.hairTip ?? [0, 0] });
  // Arms last: they cross the body and reach the head.
  const handA = limb(-4.4 * sq, shY, -1, p.armA, b.upper, b.fore, pal.shirtL, pal.skin, 2.5, 1, p.armAk);
  const hand = limb(4.4 * sq, shY, 1, ex.umbrella ? [170, 178] : p.armB, b.upper, b.fore, pal.shirtD, pal.skinD, 2.5, 1, p.armBk);
  if (p.props.cones !== undefined) {
    // Each apple crosses from one hand to the other on an arc, a third of a cycle apart.
    for (let i = 0; i < 3; i++) {
      const s = (((p.props.cones * 3 + (i * 2) / 3) % 2) + 2) % 2;
      const [from, to] = s < 1 ? [handA, hand] : [hand, handA];
      const k = s % 1;
      const cx = Math.round(mix(from[0], to[0], k));
      const cy = Math.round(mix(from[1], to[1], k) - 108 * k * (1 - k)) - 2;
      put(cx, cy, '#e8735a');
      put(cx + 1, cy, '#c8402a');
      put(cx, cy + 1, '#c8402a');
      put(cx + 1, cy + 1, '#9a2a1c');
    }
  }
  return finish(R.shapes, p, 0, 0, 1, { hand, head: [0, chinY - HEAD_TALL * 0.45], crown: [0, chinY - HEAD_TALL] });
}

/** Draw a pose facing `dir` (1 right, -1 left; ignored front on). */
export function render(p: Pose, dir: 1 | -1 = 1, ex: Extras = {}, b: Build = BUILD): Figure {
  return p.view === 'side' ? drawSide(p, dir, b, ex) : drawFront(p, b, ex);
}

/** The character in `mode` at time `t`, side on unless `view` says otherwise. */
export function figure(mode: Mode, t: number, dir: 1 | -1, view: View = 'side', ctx: PoseContext = {}): Figure {
  return render(pose(mode, t, view, ctx), dir);
}

// ---------------------------------------------------------------- car

const CAR = {
  body: '#2f8f86',
  bodyD: '#1f655e',
  glass: '#bfe3e6',
  tyre: '#1d1916',
  hub: '#9a948c',
  lamp: '#ffd77a',
  tail: '#d2402a',
};

/**
 * The car, origin at the middle of its wheelbase on the road, in prop units
 * (two art pixels each). With a driver, his head shows through the side window.
 */
export function car(dir: 1 | -1, t: number, moving: boolean, driver: boolean, shake = 0): Pixel[] {
  const out: Pixel[] = [];
  const jolt = shake ? (Math.floor(t * 30) % 2 ? 1 : 0) : 0;
  const put = (x: number, y: number, c: string) => out.push([x * dir || 0, y - (y < -1 ? jolt : 0), c]);
  for (let x = -4; x <= 3; x++) put(x, -9, CAR.body);
  for (let y = -8; y <= -6; y++) for (let x = -5; x <= 4; x++) put(x, y, x === -5 || x === 4 || x === 0 ? CAR.body : CAR.glass);
  if (driver) {
    for (const x of [1, 2, 3]) put(x, -8, C.hair);
    put(1, -7, C.grey);
    put(2, -7, C.skin);
    put(3, -7, C.frame);
    put(2, -6, C.beard);
    put(3, -6, C.beard);
  }
  for (let y = -5; y <= -2; y++) for (let x = -8; x <= 7; x++) put(x, y, y === -2 ? CAR.bodyD : CAR.body);
  put(7, -4, CAR.lamp);
  put(-8, -4, CAR.tail);
  put(-1, -4, CAR.bodyD);
  const spin = moving ? Math.floor(t * 12) % 2 : 0;
  for (const cx of [-5, 4]) {
    for (let x = cx - 1; x <= cx + 1; x++) for (let y = -2; y <= 0; y++) put(x, y, CAR.tyre);
    put(cx, spin ? -2 : -1, CAR.hub);
  }
  return out;
}

/** 3×5 pixel glyphs: Zs, and the symbols for grawlix and emanata. */
export const GLYPHS: Record<string, string[]> = {
  z: ['###', '..#', '.#.', '#..', '###'],
  '!': ['.#.', '.#.', '.#.', '...', '.#.'],
  '?': ['##.', '..#', '.#.', '...', '.#.'],
  '#': ['#.#', '###', '#.#', '###', '#.#'],
  '@': ['.##', '#.#', '###', '#..', '.##'],
  '*': ['...', '#.#', '.#.', '#.#', '...'],
  '%': ['#.#', '..#', '.#.', '#..', '#.#'],
  $: ['.##', '##.', '.#.', '.##', '##.'],
  '&': ['.#.', '#.#', '.#.', '#.#', '.##'],
  '.': ['...', '...', '...', '...', '.#.'],
};
