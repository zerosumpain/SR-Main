// The Daft Derby racers, drawn: one ink line, flat paint, a body, two eyes, a
// mouth and whatever makes each of them themselves. A 100 × 120 box, feet on 114.
import type { RacerId } from '$lib/games/daft-derby-racers';

/** Path, paint ('none' for a bare line), line width (0 for no line). */
export type Shape = [d: string, fill: string, line?: number];

export interface Art {
  body: Shape[];
  /** Behind the body: capes, tails, balloons. */
  back?: Shape[];
  /** In front: hats, arms, spectacles. */
  front?: Shape[];
  /** Centres of the two eyes, and their size. None: the racer hides them. */
  eyes?: [x1: number, y1: number, x2: number, y2: number, r: number];
  shut?: boolean;
  mouth?: string;
  legs?: boolean;
}

export const INK = '#2a2019';
/** Arms and legs: ink round this, so they show on the dark board and phone. */
export const LIMB = '#c79a72';
const oval = (x: number, y: number, rx: number, ry = rx) => `M${x - rx} ${y}a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0z`;
const box = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h${-w}z`;

const RED = '#d8452f';
const ORANGE = '#ec8a34';
const YELLOW = '#f4c542';
const GREEN = '#5fa35a';
const TEAL = '#3f9c95';
const BLUE = '#4a7fc1';
const NAVY = '#2f4470';
const PURPLE = '#8a5fae';
const PINK = '#ee93a8';
const CREAM = '#fbeed3';
const BROWN = '#8f5d3a';
const TAN = '#dba976';
const GREY = '#a9a69d';
const DARK = '#4b423b';
const WHITE = '#fffaf0';

const SMILE = 'M40 66q10 9 20 0';
const GRIN = 'M37 63q13 18 26 0z';
const FLAT = 'M42 68h16';
const FROWN = 'M41 70q9-8 18 0';
const O = oval(50, 69, 4, 5);

/** The body most of them share: a bean standing up. */
const bean = (fill: string): Shape[] => [['M50 24c20 0 27 18 27 40s-8 38-27 38-27-16-27-38 7-40 27-40z', fill]];
const round = (fill: string): Shape[] => [[oval(50, 66, 34, 36), fill]];
const EYES: Art['eyes'] = [41, 50, 59, 50, 7];

export const ART: Record<RacerId, Art> = {
  treacle: {
    body: [['M50 28c18 0 24 14 25 32 1 14 12 30 16 42H9c4-12 15-28 16-42 1-18 7-32 25-32z', BROWN]],
    front: [[oval(50, 22, 13, 11), GREY], [oval(41, 50, 10), 'none', 2.5], [oval(59, 50, 10), 'none', 2.5], ['M18 92q8-12 14 0t14 0 14 0 14 0 9-2l6 12H11z', '#5e3a22']],
    eyes: [41, 50, 59, 50, 5],
    mouth: SMILE,
    legs: false,
  },
  nearly: { body: bean(BLUE), back: [['M30 48L8 98l28-4z', RED], ['M70 48l22 50-28-4z', RED]], front: [['M50 78l3 7 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1z', YELLOW, 2], ['M25 44h50v5l-10 6H35l-10-6z', 'none', 2.5]], eyes: EYES, mouth: FROWN },
  swift: { body: bean('#e9e2f2'), front: [['M30 27h40l-5-22H35z', DARK], ['M22 27h56v5H22z', DARK], [oval(60, 50, 11), 'none', 2.5], ['M70 56l6 26', 'none', 2], ['M37 63q6-6 13 0 7-6 13 0-6 6-13 1-7 5-13-1z', DARK, 1.5]], eyes: EYES },
  brian: { body: round(YELLOW), front: [['M14 60L4 40M86 60l10-20', 'none', 4], [oval(27, 62, 5, 3.5), PINK, 0], [oval(73, 62, 5, 3.5), PINK, 0]], eyes: EYES, mouth: GRIN },
  harriet: {
    back: [['M50 2c22 0 32 15 32 29 0 16-20 27-24 34H42c-4-7-24-18-24-34C18 17 28 2 50 2z', RED], ['M50 2c9 0 13 15 13 29 0 16-6 27-8 34H45c-2-7-8-18-8-34C37 17 41 2 50 2z', YELLOW], ['M42 65l-6 17M58 65l6 17', 'none', 2.5]],
    body: [['M28 82h44l-5 28H33z', TAN]],
    front: [['M29 90h42M31 100h38', 'none', 2]],
    eyes: [42, 34, 58, 34, 7],
    mouth: 'M42 48q8 8 16 0',
    legs: false,
  },
  sid: { body: bean('#7f93c4'), front: [['M27 40c2-22 28-34 60-14l4 14-14-8c-14-2-30 2-50 8z', PURPLE], [oval(90, 42, 5), WHITE, 2], ['M24 74q26 12 52 0v20q-26 14-52 0z', CREAM, 2.5]], eyes: EYES, shut: true, mouth: O },
  fudge: { body: bean(WHITE), back: [['M30 42L10 34l12 14-14 4 18 8zM70 42l20-8-12 14 14 4-18 8z', GREY]], front: [[oval(41, 50, 11), 'none', 3], [oval(59, 50, 11), 'none', 3], ['M50 74v27M43 82h2M43 91h2', 'none', 2.5], ['M74 74l8-4 10 22q-9 8-18 0z', GREEN, 2.5]], eyes: EYES, mouth: SMILE },
  edna: { body: bean('#c98bb0'), front: [['M27 44c-4-26 50-26 46 0-12-9-34-9-46 0z', GREY], ['M78 70h10M84 70v42', 'none', 4], ['M30 80h40', 'none', 2.5]], eyes: EYES, mouth: FLAT },
  nigel: { body: bean(ORANGE), back: [['M72 90q26 2 20-26', 'none', 6]], front: [['M28 40l-2-22 16 12zM72 40l2-22-16 12z', ORANGE], ['M22 60l14 3M22 70l14-2M78 60l-14 3M78 70l-14-2', 'none', 2]], eyes: EYES, mouth: 'M40 64q14 12 22-4' },
  nan: { body: bean(PINK), back: [[box(12, 52, 16, 38), RED], [box(72, 52, 16, 38), RED], ['M12 52l8-14 8 14zM72 52l8-14 8 14z', WHITE], ['M14 90l6 22 6-22zM74 90l6 22 6-22z', ORANGE]], front: [['M28 40c0-24 44-24 44 0z', GREY], [oval(41, 50, 11), 'none', 3.5], [oval(59, 50, 11), 'none', 3.5]], eyes: EYES, mouth: GRIN, legs: false },
  sue: { body: bean(GREEN), front: [['M24 38q26-20 52 0l-4 6H28z', PURPLE], [box(62, 74, 28, 24), TAN], ['M68 74q8-16 16 0', 'none', 2.5], ['M68 86h16l-4-4M84 90H68l4 4', 'none', 2]], eyes: EYES, mouth: SMILE },
  doug: { body: round(DARK), front: [['M24 40c0-26 52-26 52 0z', YELLOW], ['M18 40h64', 'none', 5], [oval(50, 28, 6), WHITE, 2.5], [oval(50, 61, 8, 6), PINK], ['M12 72q-10 8-4 20l14-6zM88 72q10 8 4 20l-14-6z', PINK]], eyes: [38, 51, 62, 51, 5], mouth: 'M42 74q8 6 16 0' },
  lil: { body: bean('#f0a0c4'), front: [['M50 24q-22-20-26 4M50 24q22-20 26 4', RED], [oval(80, 82, 13), WHITE], ['M80 74v8l6 4', 'none', 2.5], ['M18 44l-10-4M20 56H8', 'none', 2.5]], eyes: [40, 50, 60, 50, 9], mouth: O },
  pam: { body: bean(RED), back: [['M36 26q-18-4-20 22l12-6zM64 26q18-4 20 22l-12-6z', YELLOW]], front: [['M4 66l8-8 4 6 8-6 2 10 8 4-8 6 0 10-9-4-8 6-2-10-7-3 6-6zM96 66l-8-8-4 6-8-6-2 10-8 4 8 6 0 10 9-4 8 6 2-10 7-3-6-6z', WHITE, 2.5]], eyes: EYES, mouth: GRIN },
  mog: { body: bean(PURPLE), front: [['M30 34l-6-24 18 12h16l18-12-6 24z', PURPLE], ['M50 26l3 5 6 1-4 4 1 6-6-3-6 3 1-6-4-4 6-1z', YELLOW, 1.5], [oval(50, 90, 15), '#bfe6ee'], ['M42 84q4-6 10-6', 'none', 2], ['M20 64l16-1M80 64l-16-1', 'none', 2]], eyes: [41, 52, 59, 52, 6], mouth: 'M43 66q4 4 7 0 3 4 7 0' },
  dave: { body: bean(WHITE), front: [['M24 44C10 6 90 6 76 44 66 30 34 30 24 44z', '#5a3825'], ['M31 45h17v10q-8 6-17 0zM52 45h17v10q-9 6-17 0zM48 47h4', ORANGE, 2.5], ['M38 76l12 14 12-14', 'none', 2.5], ['M76 66l18-24', 'none', 5]], mouth: GRIN },
  drizzle: { body: [['M50 14c10 20 30 32 30 56 0 20-14 32-30 32S20 90 20 70c0-24 20-36 30-56z', '#8cc4e4']], front: [['M24 98q10-10 20 0M56 98q10-10 20 0', 'none', 2.5], ['M36 60q-6 10 0 13 6-3 0-13z', WHITE, 1.5]], eyes: [41, 54, 59, 54, 7], mouth: FROWN },
  jean: { body: bean('#6fb36a'), front: [['M28 40Q24 8 50 14t22 26q-8-12-22-12t-22 12z', RED], ['M31 38l14 5M69 38l-14 5', 'none', 3.5], [oval(50, 78, 4), WHITE, 1.5], [oval(39, 75, 4), WHITE, 1.5], [oval(61, 75, 4), WHITE, 1.5]], eyes: EYES, mouth: FROWN },
  skin: { body: [['M46 14h9l3 18c14 6 18 20 18 36 0 22-10 34-26 34S24 90 24 68c0-16 5-30 19-36z', YELLOW]], back: [['M30 66Q6 72 4 104q18-4 32-14zM70 66q24 6 26 38-18-4-32-14z', YELLOW]], front: [['M46 14h9l1 6H45z', BROWN, 2]], eyes: [42, 54, 58, 54, 6], mouth: 'M40 68q12 8 20-4' },
  kev: { body: bean(TEAL), front: [['M27 36h46v7H27z', WHITE, 2.5], ['M73 39l16-6-4 9 6 6z', WHITE, 2.5], ['M66 92l28-14', 'none', 8], [oval(94, 76, 7, 5), RED], ['M26 82h48', 'none', 5]], eyes: [41, 53, 59, 53, 6], mouth: FLAT },
  elbows: { body: bean('#d99ac0'), front: [['M26 42c-6-32 54-32 48 0q-10-14-24-14t-24 14z', WHITE], [oval(50, 14, 9, 8), WHITE], ['M26 66L4 74l18 14M74 66l22 8-18 14', 'none', 6], [oval(41, 51, 10), 'none', 2.5], [oval(59, 51, 10), 'none', 2.5]], eyes: [41, 51, 59, 51, 5], mouth: FROWN },
  gob: { body: round('#c96a4a'), front: [['M22 58h56q0 34-28 34T22 58z', '#5c1720'], ['M28 58l5 9 5-9zM42 58l5 9 5-9zM56 58l5 9 5-9zM68 58l4 8 4-8z', WHITE, 1.5], ['M36 82q14-10 28 0-6 10-14 10t-14-10z', PINK, 2]], eyes: [38, 43, 62, 43, 7] },
  bulk: { body: [['M14 60c0-14 12-20 20-18 0-14 32-14 32 0 8-2 20 4 20 18l-4 26-10 2-2 14H30l-2-14-10-2z', TAN]], front: [['M50 28q-4-10 6-12-2 6 4 6', 'none', 3], ['M30 84h40l-4 18H34z', WHITE], [oval(50, 66, 5, 4), BLUE, 2]], eyes: [42, 50, 58, 50, 6], mouth: 'M36 42l10 3M64 42l-10 3' },
  lionel: { body: [['M50 34c26 0 38 18 38 38 0 20-16 30-38 30S12 92 12 72c0-20 12-38 38-38z', '#7cb84c'], [oval(32, 34, 13), '#7cb84c'], [oval(68, 34, 13), '#7cb84c']], front: [['M14 96q-12 4-10 14h22zM86 96q12 4 10 14H74z', '#7cb84c']], eyes: [32, 33, 68, 33, 8], mouth: 'M26 66q24 20 48 0', legs: false },
  clive: { body: [['M50 30c22 0 30 16 30 34S70 98 50 98 20 82 20 64s8-34 30-34z', '#e88f9c']], front: [['M24 84q-20 4-18-10M30 92q-14 16-22 8M42 97q-2 16-12 14M76 84q20 4 18-10M70 92q14 16 22 8M58 97q2 16 12 14', 'none', 5]], eyes: [40, 54, 60, 54, 9], mouth: 'M43 73q7 6 14 0', legs: false },
  jeeves: { body: [...bean('#5d5560'), [oval(50, 47, 22, 21), TAN]], front: [['M38 74h24v28H38z', WHITE, 2], ['M50 76l-10-5v10zM50 76l10-5v10z', DARK, 2], ['M28 42Q32 22 50 24t22 18q-10-8-22-8t-22 8z', DARK], ['M70 82h26M76 82q7-12 14 0z', GREY, 2.5]], eyes: [42, 47, 58, 47, 5], mouth: 'M43 59q7 5 14 0' },
  worm: { body: [['M34 40c0-22 32-22 32 0 0 14-6 22-4 34 2 14 28 8 28 22 0 10-14 12-32 12-22 0-30-10-28-30 1-14 4-24 4-38z', '#e79a86']], front: [['M34 62q14 6 28 0M32 78q14 8 30 0M46 106q4-10 16-14M70 107q0-10 6-16', 'none', 2.5], [oval(57, 40, 9), 'none', 2.5]], eyes: [43, 40, 57, 40, 6], mouth: 'M42 53q10 7 16-2', legs: false },
  simon: { body: [['M50 100C10 74 10 34 32 30q14-2 18 14 4-16 18-14c22 4 22 44-18 70z', '#e8657a']], front: [['M20 24q0-10 7-5 7-5 7 5 0 5-7 10-7-5-7-10zM76 14q0-8 5-4 5-4 5 4 0 4-5 8-5-4-5-8z', RED, 2]], eyes: [40, 54, 60, 54, 7], mouth: SMILE },
  neville: { body: bean('#c9b28a'), front: [['M24 34h52l-8-20q-18-8-36 0z', BROWN], ['M16 34h68v5H16z', BROWN], ['M50 52q-4 8-22 14-4 8 10 7 14-1 20-9z', '#eac79a'], [oval(82, 74, 11), '#d8eef0'], ['M82 85v18', 'none', 4]], eyes: [42, 48, 60, 48, 6], mouth: 'M50 78h12' },
  hector: { body: round(PURPLE), front: [['M28 34l4-20 12 10 6-14 6 14 12-10 4 20z', YELLOW], ['M58 66l30-12v28L58 74z', RED], ['M90 60l8-4M91 68h8M90 76l8 4', 'none', 2.5]], eyes: [38, 50, 58, 50, 6], mouth: O },
  ruth: { body: bean('#4a64a0'), front: [['M30 32q20-22 40 0v6H30z', NAVY], ['M24 38h52', 'none', 4], [box(16, 68, 24, 30), CREAM], ['M21 76h14M21 82h14M21 88h9', 'none', 2], ['M64 74l12-3v7q-6 8-12 3z', GREY, 2.5], ['M31 44h16v10H31zM53 44h16v10H53z', 'none', 2.5]], eyes: [39, 49, 61, 49, 4], mouth: FLAT },
};

export { box, oval };
