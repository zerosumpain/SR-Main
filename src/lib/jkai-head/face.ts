// src/lib/jkai-head/face.ts
//
// jkai's face. A drawn character, never a photograph: jk's crop, beard and
// heavy black glasses, in the colours of the rambler on the front page and of
// JKai in Wildmind ($lib/landing/ramblers/rig, client/scene/person there), cut
// in flat planes the way Wildmind's people are.
//
// One picture holds every mood. The wearer's class shows one: `dreaming` shuts
// the eyes and lets the thought out, `asking` lifts the brows, `telling`
// smiles. FACE_CSS does it, and is all the styling the picture needs.

export type Mood = 'dreaming' | 'asking' | 'telling';

const C = {
  skin: '#eab48a', shade: '#c98a62', light: '#f4c9a4', lip: '#b5654a',
  hair: '#4a2a14', warm: '#74471f', grey: '#8d8174', silver: '#b9ad9e',
  beard: '#6b3d1e', beardD: '#4a2a14', beardL: '#8f5a30',
  frame: '#17120e', lens: '#dfe8ea', eye: '#5f7f95', ink: '#1a1008',
  shirt: '#d4621a', shirtD: '#a94a10', collar: '#f3e9d8', scarf: '#2f8f86', scarfD: '#226c66',
};

const p = (d: string, fill: string, cls = '') => `<path${cls ? ` class="${cls}"` : ''} d="${d}" fill="${fill}"/>`;
const l = (d: string, stroke: string, w: number, cls = '') => `<path${cls ? ` class="${cls}"` : ''} d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

/** Drawn on 96 by 96, to be cropped by a circle or left square. */
export const FACE_SVG = [
  '<svg viewBox="0 0 96 96" aria-hidden="true" focusable="false">',
  // Shoulders, collar and the scarf he wears in the valley.
  p('M8 96 L14 84 L34 77 L62 77 L82 84 L88 96Z', C.shirt),
  p('M62 77 L82 84 L88 96 L66 96Z', C.shirtD),
  p('M33 79 L41 73 L48 86 L38 91Z', C.collar),
  p('M63 79 L55 73 L48 86 L58 91Z', C.collar),
  p('M32 75 L64 75 L67 82 L48 88 L29 82Z', C.scarf),
  p('M48 88 L67 82 L64 75 L52 78Z', C.scarfD),
  '<g class="head">',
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
  // Hair: grey cut close at the sides, brown swept up off the brow.
  p('M23 45 L22 30 L28 20 L33 25 L28 32 L27 45Z', C.grey),
  p('M73 45 L74 30 L68 20 L63 25 L68 32 L69 45Z', C.grey),
  p('M26 30 L25 21 L31 13 L36 14 L40 8 L45 11 L52 6 L55 10 L63 10 L64 14 L70 19 L70 30 L64 24 L52 26 L40 22 L32 24Z', C.hair),
  p('M40 22 L36 14 L40 8 L45 11 L52 6 L52 17Z', C.warm),
  p('M55 10 L63 10 L64 14 L60 21 L53 18Z', C.warm),
  l('M31 20 L34 16 M44 18 L47 12 M57 20 L61 14 M65 24 L66 19 M50 22 L53 19', C.silver, 1.2),
  // Eyes, behind the glasses.
  p('M27 40 L45 41 L44 53 L30 53Z', C.lens),
  p('M69 40 L51 41 L52 53 L66 53Z', C.lens),
  '<g class="open">',
  `<circle cx="37.5" cy="47" r="3.9" fill="${C.eye}"/><circle cx="58.5" cy="47" r="3.9" fill="${C.eye}"/>`,
  `<circle cx="37.5" cy="47" r="2" fill="${C.ink}"/><circle cx="58.5" cy="47" r="2" fill="${C.ink}"/>`,
  '<circle cx="38.9" cy="45.6" r="1" fill="#fff"/><circle cx="59.9" cy="45.6" r="1" fill="#fff"/>',
  '</g>',
  '<g class="shut">',
  p('M27 40 L45 41 L44 53 L30 53Z', C.skin),
  p('M69 40 L51 41 L52 53 L66 53Z', C.skin),
  l('M31.5 47.8 Q37.5 51.6 42.5 47.8 M53.5 47.8 Q58.5 51.6 64.5 47.8', C.ink, 1.9),
  '</g>',
  l('M27 40 L45 41 L44 53 L30 53Z', C.frame, 3.4),
  l('M69 40 L51 41 L52 53 L66 53Z', C.frame, 3.4),
  l('M45 43.4 L51 43.4 M27 41 L22 42.5 M69 41 L74 42.5', C.frame, 3.4),
  l('M31.5 43.8 L35 43.8 M55 43.8 L57.5 43.8', '#ffffff', 1.3),
  // Nose over the bridge of the glasses, brows over the rims.
  p('M46 45 L50 45 L52.5 56 L48 58.5 L43.5 56Z', C.light),
  p('M50 45 L52.5 56 L48 58.5 L49 50Z', C.shade),
  '<g class="brows">',
  p('M28 36.6 L35 33.4 L44.6 35.6 L44.4 38.2 L35 36.6 L28.6 39Z', C.hair),
  p('M68 36.6 L61 33.4 L51.4 35.6 L51.6 38.2 L61 36.6 L67.4 39Z', C.hair),
  '</g>',
  '</g></svg>',
].join('');

export const FACE_CSS = `
.shut,.m-smile,.m-ask{display:none}
.dreaming .shut,.telling .m-smile,.asking .m-ask{display:inline}
.dreaming .open,.telling .m-flat,.asking .m-flat{display:none}
.asking .brows{transform:translateY(-3px)}
.telling .brows{transform:translateY(-1px)}
@media (prefers-reduced-motion:no-preference){
.dreaming .head{animation:jk-nod 5s ease-in-out infinite;transform-origin:48px 80px}
.asking .open,.telling .open{animation:jk-blink 5.5s infinite;transform-origin:48px 47px}
@keyframes jk-nod{0%,100%{transform:rotate(-2deg)}50%{transform:rotate(3deg) translateY(1px)}}
@keyframes jk-blink{0%,94%,100%{transform:scaleY(1)}97%{transform:scaleY(.1)}}
}`;
