// src/lib/jkai-head/face.ts
//
// jkai's face. A drawn character, never a photograph: jk's crop, beard and
// heavy black glasses, in the colours of the rambler on the front page and of
// JKai in Wildmind ($lib/landing/ramblers/rig, client/scene/person there), cut
// in flat planes the way Wildmind's people are.
//
// The shapes are data (`FRONT`), so the head in the corner (an SVG) and the man
// walking the front page (a canvas, $lib/landing/ramblers/paint) are one drawing.
//
// One picture holds every expression. The wearer's class shows one (`Mood`), and
// `blink` shuts the eyes for a moment on top of it. The eyes look wherever
// `--lx` and `--ly` say, in the picture's own units. FACE_CSS does it all, and
// holds still for anyone who has asked for less movement.

/** Nothing in particular; asleep and dreaming; working something out; asking; pleased; put out; delighted; seeing him off. */
export type Mood = 'resting' | 'dreaming' | 'thinking' | 'asking' | 'telling' | 'worried' | 'celebrating' | 'winking';
export const MOODS: readonly Mood[] = ['resting', 'dreaming', 'thinking', 'asking', 'telling', 'worried', 'celebrating', 'winking'];

export const C = {
  skin: '#eab48a', shade: '#c98a62', light: '#f4c9a4', lip: '#b5654a',
  hair: '#4a2a14', warm: '#74471f', grey: '#8d8174', silver: '#b9ad9e',
  beard: '#6b3d1e', beardD: '#4a2a14', beardL: '#8f5a30',
  frame: '#17120e', lens: '#dfe8ea', eye: '#5f7f95', ink: '#1a1008',
  shirt: '#d4621a', shirtD: '#a94a10', collar: '#f3e9d8', scarf: '#2f8f86', scarfD: '#226c66',
};

/** One shape: filled, or drawn as a line `w` wide. `cls` is what shows, moves or hides it. */
export interface Part {
  d: string;
  c: string;
  w?: number;
  cls?: string;
}
const p = (d: string, c: string, cls?: string): Part => ({ d, c, ...(cls ? { cls } : {}) });
const l = (d: string, c: string, w: number, cls?: string): Part => ({ d, c, w, ...(cls ? { cls } : {}) });
const dot = (x: number, y: number, r: number, c: string, cls: string): Part => p(`M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`, c, cls);

// Everything is drawn on 96 by 96.
const BUST: readonly Part[] = [
  // Shoulders, collar and the scarf he wears in the valley.
  p('M8 96 L14 84 L34 77 L62 77 L82 84 L88 96Z', C.shirt),
  p('M62 77 L82 84 L88 96 L66 96Z', C.shirtD),
  p('M33 79 L41 73 L48 86 L38 91Z', C.collar),
  p('M63 79 L55 73 L48 86 L58 91Z', C.collar),
  p('M32 75 L64 75 L67 82 L48 88 L29 82Z', C.scarf),
  p('M48 88 L67 82 L64 75 L52 78Z', C.scarfD),
];

/** His head from the front. */
export const FRONT: readonly Part[] = [
  // Ears, then the skull: a broad brow, a jaw that narrows.
  p('M20 43 L25 41 L27 56 L22 54Z', C.shade),
  p('M76 43 L71 41 L69 56 L74 54Z', C.shade),
  p('M25 28 L34 19 L62 19 L71 28 L72 52 L66 70 L55 78 L41 78 L30 70 L24 52Z', C.skin),
  p('M62 19 L71 28 L72 52 L66 70 L62 60 L64 38Z', C.shade),
  p('M34 24 L58 24 L55 34 L38 34Z', C.light),
  // The beard: up the sides to the hair, full at the chin, greying there.
  p('M24 46 L28 48 L31 57 L38 60 L48 57 L58 60 L65 57 L68 48 L72 46 L71 62 L66 74 L55 83 L41 83 L30 74 L25 62Z', C.beard),
  p('M65 57 L68 48 L72 46 L71 62 L66 74 L55 83 L48 83 L58 70Z', C.beardD),
  p('M31 57 L38 60 L40 70 L34 72 L28 62Z', C.beardL),
  p('M41 73 L48 71 L55 73 L53 82 L43 82Z', C.beardL),
  l('M43 75 L44 80 M48 74 L48 81 M53 75 L52 80 M37 73 L39 77 M59 73 L57 77', C.silver, 1.1),
  // Moustache and mouth.
  p('M36 62 L42 57 L48 59 L54 57 L60 62 L54 64 L48 62 L42 64Z', C.beardD),
  l('M42 66.5 L48 67.5 L54 66.5', C.lip, 2.4, 'm-flat'),
  p('M40 65 L48 67 L56 65 L53 70 L48 71.5 L43 70Z', C.lip, 'm-smile'),
  p('M42.5 66 L48 67.4 L53.5 66 L52 68 L48 69 L44 68Z', C.collar, 'm-smile'),
  p('M45 65.5 L51 65.5 L52 69 L48 71 L44 69Z', C.lip, 'm-ask'),
  l('M42 69 Q48 63.6 54 69', C.lip, 2.6, 'm-frown'),
  l('M43.5 68.4 L49 67.4 L54.5 65', C.lip, 2.6, 'm-hmm'),
  p('M39 64 L48 66 L57 64 L54.5 72 L48 75 L41.5 72Z', '#5a1f18', 'm-grin'),
  p('M40.4 64.6 L48 66.3 L55.6 64.6 L54.8 67.6 L48 69 L41.2 67.6Z', C.collar, 'm-grin'),
  p('M44 72.4 L48 70.6 L52 72.4 L48 75Z', C.lip, 'm-grin'),
  // Hair: grey cut close at the sides, brown swept up off the brow.
  p('M23 45 L22 30 L28 20 L33 25 L28 32 L27 45Z', C.grey),
  p('M73 45 L74 30 L68 20 L63 25 L68 32 L69 45Z', C.grey),
  p('M26 30 L25 21 L31 13 L36 14 L40 8 L45 11 L52 6 L55 10 L63 10 L64 14 L70 19 L70 30 L64 24 L52 26 L40 22 L32 24Z', C.hair, 'quiff'),
  p('M40 22 L36 14 L40 8 L45 11 L52 6 L52 17Z', C.warm),
  p('M55 10 L63 10 L64 14 L60 21 L53 18Z', C.warm),
  l('M31 20 L34 16 M44 18 L47 12 M57 20 L61 14 M65 24 L66 19 M50 22 L53 19', C.silver, 1.2),
  // Eyes, behind the glasses.
  p('M27 40 L45 41 L44 53 L30 53Z', C.lens),
  p('M69 40 L51 41 L52 53 L66 53Z', C.lens),
  ...(['l', 'r'] as const).flatMap((side) => {
    const x = side === 'l' ? 37.5 : 58.5;
    const lens = side === 'l' ? 'M27 40 L45 41 L44 53 L30 53Z' : 'M69 40 L51 41 L52 53 L66 53Z';
    return [
      dot(x, 47, 3.9, C.eye, `open look ${side}`),
      dot(x, 47, 2, C.ink, `open look ${side}`),
      dot(x + 1.4, 45.6, 1, '#ffffff', `open look ${side}`),
      p(lens, C.skin, `shut ${side}`),
      l(`M${x - 5} 47.8 Q${x} 51.6 ${x + 5} 47.8`, C.ink, 1.9, `shut ${side}`),
      p(lens, C.skin, `glad ${side}`),
      l(`M${x - 5} 49 Q${x} 43.6 ${x + 5} 49`, C.ink, 2.1, `glad ${side}`),
    ];
  }),
  l('M27 40 L45 41 L44 53 L30 53Z', C.frame, 3.4),
  l('M69 40 L51 41 L52 53 L66 53Z', C.frame, 3.4),
  l('M45 43.4 L51 43.4 M27 41 L22 42.5 M69 41 L74 42.5', C.frame, 3.4),
  l('M31.5 43.8 L35 43.8 M55 43.8 L57.5 43.8', '#ffffff', 1.3),
  // Nose over the bridge of the glasses, brows over the rims.
  p('M46 45 L50 45 L52.5 56 L48 58.5 L43.5 56Z', C.light),
  p('M50 45 L52.5 56 L48 58.5 L49 50Z', C.shade),
  p('M28 36.6 L35 33.4 L44.6 35.6 L44.4 38.2 L35 36.6 L28.6 39Z', C.hair, 'brow bl'),
  p('M68 36.6 L61 33.4 L51.4 35.6 L51.6 38.2 L61 36.6 L67.4 39Z', C.hair, 'brow br'),
];

const drawn = (parts: readonly Part[]): string =>
  parts.map(({ d, c, w, cls }) => `<path${cls ? ` class="${cls}"` : ''} d="${d}" ${w ? `fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"` : `fill="${c}"`}/>`).join('');
/** Head and shoulders, to be cropped by a circle or left square. */
export const FACE_SVG = `<svg viewBox="0 0 96 96" aria-hidden="true" focusable="false">${drawn(BUST)}<g class="head">${drawn(FRONT)}</g></svg>`;


/** The same head from the side, looking right: for walking about in. */
export const SIDE: readonly Part[] = [
  p('M25 44 L22 30 L30 18 L48 18 L52 34 L48 52 L40 58 L29 54Z', C.grey),
  p('M44 26 L66 20 L72 28 L73 42 L74 66 L66 77 L48 76 L38 62 L44 50Z', C.skin),
  p('M56 24 L70 24 L72 34 L58 34Z', C.light),
  p('M44 40 L52 42 L54 58 L46 60 L42 50Z', C.shade),
  p('M39 43 L47 42 L48 53 L43 57 L38 52Z', C.skin),
  p('M46 52 L52 47 L55 57 L64 60 L73 57 L76 62 L75 73 L69 82 L56 84 L44 76 L39 63 L42 57Z', C.beard),
  p('M39 63 L42 57 L46 56 L50 68 L58 84 L56 84 L44 76Z', C.beardD),
  p('M56 60 L64 62 L66 72 L58 74 L53 66Z', C.beardL),
  l('M66 76 L65 81 M71 74 L70 79 M60 77 L60 81', C.silver, 1.2),
  p('M61 61 L70 56.5 L78 59 L76 63.4 L66 64Z', C.beardD),
  l('M69 67 L75.5 66.6', C.lip, 2.6, 'm-flat'),
  p('M66 65 L76.5 66 L75.5 70 L70 71Z', C.lip, 'm-smile'),
  p('M71 65.5 L76.5 65.5 L76 71 L71.5 71Z', C.lip, 'm-ask'),
  l('M68.5 70 L75.5 66.6', C.lip, 2.6, 'm-frown'),
  l('M69 66 L75.5 67.6', C.lip, 2.6, 'm-hmm'),
  p('M64 65 L77 66 L75.5 73.5 L69 74Z', '#5a1f18', 'm-grin'),
  p('M65 65.4 L76.8 66.3 L76 69 L67 68.6Z', C.collar, 'm-grin'),
  p('M24 34 L22 22 L30 12 L37 13 L43 7 L50 9 L59 4 L64 8 L73 8 L76 16 L73 27 L64 23 L54 26 L50 36 L45 31 L36 32 L30 28Z', C.hair, 'quiff'),
  p('M54 26 L50 9 L59 4 L64 8 L73 8 L70 18 L62 20Z', C.warm, 'quiff'),
  l('M34 21 L38 15 M46 20 L49 13 M66 17 L69 12', C.silver, 1.2),
  p('M57 40 L74 40 L73 52 L60 53Z', C.lens),
  dot(68, 46.8, 3.7, C.eye, 'open look r'),
  dot(68.8, 46.8, 2, C.ink, 'open look r'),
  p('M57 40 L74 40 L73 52 L60 53Z', C.skin, 'shut r'),
  l('M62 48 Q67 51.4 72 48', C.ink, 1.9, 'shut r'),
  p('M57 40 L74 40 L73 52 L60 53Z', C.skin, 'glad r'),
  l('M62 49 Q67 43.8 72 49', C.ink, 2.1, 'glad r'),
  l('M57 40 L74 40 L73 52 L60 53Z M57 42 L43 45', C.frame, 3.6),
  p('M73.5 43 L81.5 55 L77 58.5 L71.5 57 L72.5 50Z', C.light),
  p('M57 37.4 L65 33.4 L75 35.4 L75 38.2 L65 36.4 L58 39.8Z', C.hair, 'brow br'),
];

/** And from behind, on a rope. */
export const BACK: readonly Part[] = [
  p('M20 43 L25 41 L27 56 L22 54Z', C.shade),
  p('M76 43 L71 41 L69 56 L74 54Z', C.shade),
  p('M27 56 L69 56 L64 72 L56 80 L40 80 L32 72Z', C.beard),
  p('M23 46 L22 30 L30 20 L66 20 L74 30 L73 46 L68 64 L58 72 L38 72 L28 64Z', C.grey),
  p('M38 66 L58 66 L58 80 L38 80Z', C.shade),
  p('M24 34 L25 21 L31 13 L36 14 L40 8 L45 11 L52 6 L55 10 L63 10 L64 14 L70 19 L72 34 L66 46 L56 42 L48 48 L38 43 L30 47Z', C.hair, 'quiff'),
  p('M44 40 L38 22 L45 11 L52 6 L54 24Z', C.warm, 'quiff'),
  l('M33 27 L36 20 M50 28 L53 19 M62 30 L63 22', C.silver, 1.2),
];

export const FACE_CSS = `
.shut,.glad,.m-smile,.m-ask,.m-frown,.m-hmm,.m-grin{display:none}
.dreaming .shut,.blink .shut,.winking .shut.r,.celebrating .glad,.telling .m-smile,.winking .m-smile,.asking .m-ask,.worried .m-frown,.thinking .m-hmm,.celebrating .m-grin{display:inline}
.dreaming .open,.blink .open,.winking .open.r,.celebrating .open,.celebrating .shut,.telling .m-flat,.winking .m-flat,.asking .m-flat,.worried .m-flat,.thinking .m-flat,.celebrating .m-flat{display:none}
.look{transform:translate(calc(var(--lx,0)*1px),calc(var(--ly,0)*1px))}
.bl{transform-origin:36px 36px}.br{transform-origin:60px 36px}
.asking .brow{transform:translateY(-3px)}
.telling .brow{transform:translateY(-1px)}
.celebrating .brow{transform:translateY(-3.5px)}
.worried .bl{transform:translateY(-.5px) rotate(-14deg)}
.worried .br{transform:translateY(-.5px) rotate(14deg)}
.thinking .bl{transform:translateY(1px) rotate(5deg)}
.thinking .br{transform:translateY(-4px) rotate(4deg)}
.winking .bl{transform:translateY(-2.5px)}
.winking .br{transform:translateY(1px)}
.head{transform-origin:48px 80px}
@media (prefers-reduced-motion:no-preference){
.look,.brow{transition:transform .22s ease-out}
.dreaming .head{animation:jk-nod 5s ease-in-out infinite}
.thinking .head{animation:jk-ponder 6s ease-in-out infinite}
.asking .head{animation:jk-tilt 4s ease-in-out infinite}
.worried .head{animation:jk-shake 5s ease-in-out infinite}
.celebrating .head{animation:jk-hop .5s ease-out 5}
.winking .head{animation:jk-tilt 1.2s ease-out}
@keyframes jk-nod{0%,100%{transform:rotate(-2deg)}50%{transform:rotate(3deg) translateY(1px)}}
@keyframes jk-ponder{0%,100%{transform:rotate(-3deg)}45%,60%{transform:rotate(4deg)}}
@keyframes jk-tilt{0%,60%,100%{transform:none}75%,90%{transform:rotate(-5deg)}}
@keyframes jk-shake{0%,70%,100%{transform:none}76%,88%{transform:rotate(-2.5deg)}82%,94%{transform:rotate(2.5deg)}}
@keyframes jk-hop{0%,100%{transform:none}30%{transform:translateY(-6px) rotate(-4deg)}65%{transform:translateY(-2px) rotate(4deg)}}
}`;
