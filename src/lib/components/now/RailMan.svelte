<svelte:options css="injected" />

<script lang="ts">
  // The rambler on the rail: what he does is in $lib/landing/ramblers/climber,
  // this draws it. His canvas is only as big as he is and is moved by a
  // transform; he is drawn afresh a few times a second, which is plenty
  // at his size, and not at all while nothing about him changes.
  //
  // Decoration, so all of it is hidden from assistive tech, his words too. They
  // go up only while the visitor is still, and never over the poster's own.
  import { getContext, onMount, untrack } from 'svelte';
  import type { VitalsStore } from '$lib/vitals/store.svelte';
  import { Climber, placeBubble, type Rect } from '$lib/landing/ramblers/climber';
  import type { DayFlags } from '$lib/landing/ramblers/day';
  import { drawFigure, ROOM, type Ink } from '$lib/landing/ramblers/draw';
  import { isTopic, type ExhibitFacts } from '$lib/landing/ramblers/exhibits';
  import { errand, posts } from '$lib/landing/ramblers/errand.svelte';
  import { moodNow } from '$lib/landing/ramblers/mood-now';
  import { said } from '$lib/landing/ramblers/said';
  import { useStage } from '$lib/now/stage.svelte';

  let { day, facts, count }: { day: DayFlags; facts: () => ExhibitFacts; count: number } = $props();

  const stage = useStage()!;
  const vitals = getContext<VitalsStore | undefined>('vitals');

  /** How wide he is, in his own pixels. */
  const WIDE = 17;
  /** Between two drawings of him: busy with something, and only standing there breathing. */
  const BUSY_MS = 100;
  const IDLE_MS = 260;

  let him: HTMLElement;
  let canvas: HTMLCanvasElement;
  let link: HTMLAnchorElement;
  let bubble: HTMLElement;
  let words = $state<{ text: string; x: number; y: number; w: number; tail: number } | null>(null);
  let wake = () => {};
  /** Set while he is there to hear of it. */
  let man: Climber | null = null;

  onMount(() => {
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    const rail = him.parentElement!;
    const ctx = canvas.getContext('2d')!;
    let [P, step, gutter, top] = [1, 24, 20, 0];
    let ink: Ink = { ink: '', paper: '', muted: '', font: '' };
    let scarf = false;
    let movedAt = performance.now();
    let last = 0;
    let drawnAt = -Infinity;
    let drawnAs = '';
    let speaking: object | null = null;
    let raf = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    // He comes in from the end the visitor came from: up out of the doors, or down from the bar.
    const from = stage.at > count / 2 ? count + 1 : -3;
    man = new Climber(stage.at < 0.02 || calm.matches || stage.held ? stage.at : from, facts, said);
    if (calm.matches || stage.held) man.freeze(true);
    // Development only: `railman.bubble` in the console.
    if (import.meta.env.DEV) Object.defineProperty(window, 'railman', { configurable: true, get: () => man });

    const size = () => {
      const dpr = devicePixelRatio || 1;
      const box = rail.getBoundingClientRect();
      [gutter, step, top] = [box.width, box.height / Math.max(1, count - 1), box.top];
      // As big as the margin takes, in whole pixels of the screen.
      P = Math.max(1, Math.floor(((gutter - 3) / WIDE) * dpr)) / dpr;
      canvas.width = Math.round(ROOM.side * 2 * P * dpr);
      canvas.height = Math.round((ROOM.up + ROOM.down) * P * dpr);
      canvas.style.cssText = `width: ${ROOM.side * 2 * P}px; height: ${(ROOM.up + ROOM.down) * P}px; left: ${-ROOM.side * P}px; top: ${-ROOM.up * P}px`;
      him.style.right = `${Math.round((gutter - 8 * P) * dpr) / dpr}px`;
      // Only where it leaves the ledges behind him free to be pressed.
      link.style.cssText = gutter > 36 ? `width: ${gutter - 15}px; left: ${-8 * P}px; height: ${39 * P}px; top: ${-39 * P}px` : 'display: none';
      drawnAs = '';
    };
    const dress = () => {
      // Through a canvas, which turns any colour the studio has picked into #rrggbb.
      const cs = getComputedStyle(rail);
      const v = (name: string) => ((ctx.fillStyle = cs.getPropertyValue(name).trim()), String(ctx.fillStyle));
      ink = { ink: v('--c-ink'), paper: v('--c-cream'), muted: '', font: '' };
      scarf = moodNow(vitals?.targetState, day).scarf;
    };

    /** What there is to read near this side of the window. */
    const reading = (left: number): Rect[] => {
      const poster = document.getElementById(stage.id ?? '')?.closest('.track')?.querySelector('.poster');
      if (!poster) return [];
      const out: Rect[] = [];
      const add = (b: DOMRect) => {
        // A line's box is taller than its letters, and a big figure's by a lot.
        if (b.width > 1 && b.right > left && b.bottom > 0 && b.top < innerHeight) out.push({ x: b.left, y: b.top + b.height * 0.12, w: b.width, h: b.height * 0.76 });
      };
      const walk = document.createTreeWalker(poster, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        if (!n.textContent?.trim() || n.parentElement!.closest('.sr-only')) continue;
        range.selectNodeContents(n);
        for (const b of range.getClientRects()) add(b);
      }
      // Letters that are painted.
      for (const el of poster.querySelectorAll('.flaps')) add(el.getBoundingClientRect());
      return out;
    };
    const speak = (text: string) => {
      const edge = rail.getBoundingClientRect().left - 10;
      // One wide shape, or a narrower one where there is only a gap.
      const shapes = [230, 160, 116].map((max) => {
        bubble.style.maxWidth = `${max}px`;
        bubble.firstChild!.textContent = text;
        return { w: Math.ceil(bubble.offsetWidth), h: bubble.offsetHeight };
      });
      const head = top + man!.at * step - 32 * P;
      const at = placeBubble(shapes, edge, head, { top: 48, bottom: innerHeight }, reading(edge - 240));
      words = at && { text, x: at.x, y: at.y, w: at.w, tail: Math.min(at.h - 12, Math.max(6, head - at.y)) };
    };

    const tick = (now: number) => {
      raf = 0;
      if (document.hidden || !man) return;
      const dt = Math.min(0.25, (now - last) / 1000);
      last = now;
      man.update(dt, { at: stage.at, still: (now - movedAt) / 1000, topic: isTopic(stage.id) ? stage.id : null });
      him.style.transform = `translateY(${(Math.round(man.at * step * devicePixelRatio) / devicePixelRatio).toFixed(2)}px)`;
      if (man.bubble !== speaking) {
        speaking = man.bubble;
        words = null;
        if (man.bubble) speak(man.bubble.text);
      }
      const as = man.held ? 'held' : man.climbing ? man.t.toFixed(1) + man.mode : '';
      const every = man.mode === 'idle' ? IDLE_MS : BUSY_MS;
      if (now - drawnAt >= every - 10 && (!as || as !== drawnAs)) {
        drawnAt = now;
        drawnAs = as;
        // The pole is on his right, the poster on his left.
        drawFigure(ctx, man, ink, { dir: man.climbing ? 1 : -1, scarf, bpm: facts().bpm ?? null, P: P * (devicePixelRatio || 1) });
      }
      if (man.held && !man.bubble) return;
      if (man.climbing && Math.abs(stage.at - man.at) > 0.001) raf = requestAnimationFrame(tick);
      else timer = setTimeout(next, BUSY_MS);
    };
    const next = () => {
      clearTimeout(timer);
      raf ||= requestAnimationFrame(tick);
    };
    wake = next;
    const moved = () => {
      movedAt = performance.now();
      if (!man?.bubble || man.held) return;
      man.hush();
      words = null;
      speaking = null;
    };
    const still = () => {
      man?.freeze(calm.matches || stage.held);
      next();
    };
    const back = () => {
      last = performance.now();
      if (!document.hidden) next();
    };

    posts.rail = () => {
      const b = him.getBoundingClientRect();
      return man ? { x: b.left, y: b.top, P } : null;
    };
    size();
    dress();
    next();
    const sized = new ResizeObserver(() => {
      size();
      moved();
      next();
    });
    sized.observe(rail);
    const dressed = setInterval(dress, 30_000);
    addEventListener('scroll', moved, { passive: true });
    calm.addEventListener('change', still);
    document.addEventListener('visibilitychange', back);
    return () => {
      posts.rail = null;
      man = null;
      wake = () => {};
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      clearInterval(dressed);
      sized.disconnect();
      removeEventListener('scroll', moved);
      calm.removeEventListener('change', still);
      document.removeEventListener('visibilitychange', back);
    };
  });

  // The cut has moved on, and he goes with it.
  $effect(() => {
    void stage.at;
    wake();
  });
  let held = untrack(() => stage.held);
  $effect(() => {
    const now = stage.held;
    untrack(() => {
      if (now === held || !man) return;
      held = now;
      const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
      man.freeze(now || calm);
      if (!calm) man.react(now ? 'hold' : 'unhold');
      wake();
    });
  });
</script>

<div class="him" class:out={errand.out} aria-hidden="true" bind:this={him}>
  <canvas bind:this={canvas}></canvas>
  <a bind:this={link} href="/rambler" tabindex="-1" title="How the rambler works">&nbsp;</a>
</div>
<!-- Two of them: one to try shapes on, one to read. -->
<p class="says trial" aria-hidden="true" bind:this={bubble}>&nbsp;</p>
{#if words && !errand.out}<p class="says" aria-hidden="true" style="left: {words.x}px; top: {words.y}px; width: {words.w}px; --tail: {words.tail}px">{words.text}</p>{/if}

<style>
  .him { position: absolute; z-index: 1; top: -2px; width: 0; height: 0; pointer-events: none; will-change: transform; }
  .out { visibility: hidden; }
  canvas { position: absolute; }
  a { position: absolute; pointer-events: auto; text-decoration: none; }
  .says { position: fixed; z-index: 1; box-sizing: border-box; margin: 0; padding: 7px 11px 8px; background: var(--c-cream); color: var(--c-ink); outline: 2px solid var(--c-ink); font-size: var(--fs-body-sm); line-height: 1.3; }
  .trial { right: 0; width: max-content; visibility: hidden; }
  /* A square tail towards his mouth, open to the rest. */
  .says:not(.trial)::before { content: ''; position: absolute; left: 100%; top: var(--tail); width: 6px; height: 6px; background: var(--c-cream); outline: 2px solid var(--c-ink); clip-path: inset(-2px -2px -2px 0); }
</style>
