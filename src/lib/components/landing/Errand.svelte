<svelte:options css="injected" />

<script lang="ts">
  // The run to the bubble (landing/ramblers/errand). The bubble asks for him
  // through `window.__srJkaiBody` ($lib/jkai-head/client): he leaps down from
  // where he is, runs along the bottom of the window and puts his head through
  // the ring. The bubble draws that head, and rises as he stands up; all there
  // is of him here by then is his legs underneath. Sent off, he runs back.
  // Mounted only while he is on the page to be asked for.
  import { onMount } from 'svelte';
  import type { JkaiBody } from '$lib/jkai-head/client';
  import { back, errand, route, whereIsHe, type Leg } from '$lib/landing/ramblers/errand.svelte';
  import { paintFigure } from '$lib/landing/ramblers/paint';
  import { BUILD, pose, render, stride, type Pose } from '$lib/landing/ramblers/rig';

  let canvas: HTMLCanvasElement;
  /** The room round his feet, in his own units. */
  const [SIDE, UP, DOWN] = [26, 56, 8];
  /** Strides a second, flat out. */
  const PACE = 5;
  /** Under the ring: the room there is, and how far he lifts it (`.wrap` and `.up` in $lib/jkai-head/client), in pixels. */
  const [ROOM, LIFT] = [16, 16];
  /** As long as the lift takes, and a little over. */
  const LIFT_MS = 350;

  onMount(() => {
    const ctx = canvas.getContext('2d')!;
    let raf = 0;
    let ring: (() => DOMRect) | null = null;
    let floor = 0;
    const size = () => {
      const dpr = devicePixelRatio || 1;
      return Math.max(2, Math.floor(1.5 * dpr + 0.01)) / dpr;
    };
    const target = (at: () => DOMRect, lifted: boolean) => {
      const r = at();
      // The bottom of the window, or above the bar a phone keeps there, as the bubble is.
      floor = Math.min(innerHeight, Math.round(r.bottom) + ROOM + (lifted ? LIFT : 0));
      return { x: r.left + r.width / 2, floor };
    };
    /** `top`: nothing of him is drawn above this line in the window. */
    const paint = (p: Pose, x: number, y: number, P: number, dir: 1 | -1, top?: number) => {
      const k = P * (devicePixelRatio || 1);
      const [w, h] = [Math.round(SIDE * 2 * k), Math.round((UP + DOWN) * k)];
      if (canvas.width !== w || canvas.height !== h) {
        [canvas.width, canvas.height] = [w, h];
        canvas.style.width = `${SIDE * 2 * P}px`;
        canvas.style.height = `${(UP + DOWN) * P}px`;
      } else ctx.clearRect(0, 0, w, h);
      canvas.style.transform = `translate(${(x - SIDE * P).toFixed(1)}px, ${(y - UP * P).toFixed(1)}px)`;
      canvas.style.visibility = 'visible';
      ctx.save();
      if (top !== undefined) {
        const cut = (top - y + UP * P) * (devicePixelRatio || 1);
        ctx.beginPath();
        ctx.rect(0, cut, w, h - cut);
        ctx.clip();
      }
      paintFigure(ctx, render(p, dir), SIDE * k, (UP - 1) * k, k);
      ctx.restore();
    };
    const play = (legs: Leg[], done: () => void) => {
      cancelAnimationFrame(raf);
      let began = performance.now();
      let i = 0;
      raf = requestAnimationFrame(function frame(now) {
        let t = Math.max(0, (now - began) / 1000);
        while (i < legs.length && t >= legs[i].secs) {
          t -= legs[i].secs;
          began += legs[i].secs * 1000;
          i++;
        }
        const leg = legs[i];
        if (!leg) return done();
        raf = requestAnimationFrame(frame);
        const k = t / leg.secs;
        const { from, to } = leg;
        const dir = to.x < from.x ? -1 : 1;
        // Down on a falling curve, up on a rising one, with a little spring either way.
        const fall = to.y > from.y ? k * k : 1 - (1 - k) * (1 - k);
        const y = leg.mode === 'jump' ? from.y + (to.y - from.y) * fall - 26 * Math.sin(Math.PI * k) : from.y;
        paint(leg.mode === 'run' ? pose('run', t, 'side', { dist: t * PACE * stride('run') }) : pose('jump', k, 'side'), from.x + (to.x - from.x) * k, y, from.P + (to.P - from.P) * k, dir);
      });
    };
    // His legs, from just inside the ring to the floor, however high it is: with
    // the bubble up they are in proportion to the head in it. No arms, whose
    // hands would show either side.
    const LEGS: Pose = { ...pose('idle', 0, 'front'), armAk: 0, armBk: 0 };
    const stand = () => {
      if (!ring) return;
      const r = ring();
      paint(LEGS, r.left + r.width / 2, floor, Math.max(1, floor - r.bottom + 4) / (BUILD.thigh + BUILD.shin), 1, r.bottom - 8);
    };
    /** Keep his legs under the bubble while it goes up or down. */
    const follow = (done?: () => void) => {
      cancelAnimationFrame(raf);
      const till = performance.now() + LIFT_MS;
      raf = requestAnimationFrame(function frame(now) {
        stand();
        if (now < till) raf = requestAnimationFrame(frame);
        else done?.();
      });
    };
    const resized = () => {
      if (!ring) return;
      target(ring, true);
      stand();
    };
    const him: JkaiBody = {
      come(at, there) {
        const from = whereIsHe();
        errand.out = true;
        ring = null;
        play(route(from, target(at, false), size()), () => {
          ring = at;
          stand();
          there();
          follow();
        });
      },
      go(at) {
        ring = at;
        // Down out of the ring first, then away.
        follow(() => {
          ring = null;
          play(back(route(whereIsHe(), target(at, false), size())), () => {
            canvas.style.visibility = 'hidden';
            errand.out = false;
          });
        });
      },
    };
    const w = window as unknown as { __srJkaiBody?: JkaiBody };
    w.__srJkaiBody = him;
    const tell = () => window.dispatchEvent(new Event('sr-jkai-body'));
    tell();
    addEventListener('resize', resized);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener('resize', resized);
      delete w.__srJkaiBody;
      errand.out = false;
      tell();
    };
  });
</script>

<canvas bind:this={canvas} aria-hidden="true"></canvas>

<style>
  /* Just behind the bubble (980), in front of everything it is in front of. */
  canvas { position: fixed; z-index: 979; top: 0; left: 0; visibility: hidden; pointer-events: none; will-change: transform; }
  @media print { canvas { display: none; } }
</style>
