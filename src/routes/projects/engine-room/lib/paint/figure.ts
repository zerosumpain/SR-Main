// figure.ts — one of the odd figures by itself, on the page's own furniture: it blinks, looks
// at the reader's pointer, and walks when it is sent somewhere else.
import type { Painting } from '$lib/now/clock';
import { being, eyeOn, facing } from './beings';
import { blink, ease, into, Ticker, wander, type Frame, type Point } from './kit';

export interface FigureData { tall: number; shape: number; fill: 'orange' | 'burnt' | 'petrol' | 'cream' | 'leaf'; /** When this changes, it walks for as long as the page takes to move it. */ going: string }
/** How long that is. */
export const WALK = 0.95;
interface FigureLay { f: Frame; tick: Ticker; look: Point }

export const figure: Painting<FigureData, FigureLay> = {
  lay: (size, d, was) => {
    const k = size.h / (d.tall + 60);
    return { f: { k, x: size.w / 2, y: size.h }, tick: was?.tick ?? new Ticker(), look: was?.look ?? { x: 0.5, y: 0 } };
  },
  paint(c, _size, l, m, d) {
    const p = m.colours;
    const dt = l.tick.step(m);
    const at = m.still ? null : into(l.f, m.at);
    const going = !m.still && m.age > 0.1 && m.changed < WALK;
    const want = going ? { x: d.going === 'web' ? 1 : -1, y: 0 } : at ? facing({ x: 0, y: -d.tall * 0.7 }, at, 260) : m.still ? { x: 0.6, y: 0 } : wander(m.t, 4);
    l.look = m.still ? want : { x: ease(l.look.x, want.x, 11, dt), y: ease(l.look.y, want.y, 11, dt) };
    c.save();
    c.translate(l.f.x, l.f.y);
    c.scale(l.f.k, l.f.k);
    // It is drawn walking to the right, so the other way is the same thing turned round.
    const back = going && d.going !== 'web';
    if (back) c.scale(-1, 1);
    being(c, { tall: d.tall, shape: d.shape, fill: p[d.fill], eye: p[eyeOn(d.fill)], look: back ? { x: -l.look.x, y: l.look.y } : l.look, open: m.still ? 1 : blink(m.t, 6), squash: 1 + (m.still ? 0 : Math.sin(m.t * 1.9) * 0.014), lean: going ? 0.08 : 0, walk: going ? m.t * 13 : null, arm: 0.1 });
    c.restore();
    return m.changed < 2 || at ? true : 'calm';
  },
};
