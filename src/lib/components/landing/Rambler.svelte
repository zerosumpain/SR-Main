<svelte:options css="injected" />

<script lang="ts">
  // The front page's resident once he is off the rail. On the wall of posters
  // he is on a pole in the margin (components/now/RailMan); at the four doors
  // after it he gets down and has the floor to himself, and this is him: one
  // viewport-sized canvas laid over the page, drawing a small character
  // who treats elements marked `use:scenery` as floors. The canvas never takes
  // a click (pointer-events: none) and is hidden from assistive tech: it is
  // decoration, and the page reads the same without it. One small link follows
  // his body, so clicking him (and only him) opens /rambler, the page that
  // explains how he works; keyboard and screen-reader visitors get the footer's
  // "How he works" link instead.
  //
  // What comes after the posters is marked `data-rambler="<topic>"`
  // (exhibits.ts); he visits the part the visitor is reading and talks about
  // it. Buttons marked `data-rambler-cue="hold"` and links marked
  // `data-rambler-hover` get a reaction.
  import { getContext, onMount } from 'svelte';
  import type { DayFlags } from '$lib/landing/ramblers/day';
  import { errand, posts } from '$lib/landing/ramblers/errand.svelte';
  import { moodNow } from '$lib/landing/ramblers/mood-now';
  import { rail } from '$lib/landing/ramblers/rail.svelte';
  import { said } from '$lib/landing/ramblers/said';
  import type { VitalsStore } from '$lib/vitals/store.svelte';
  import { drawWorld, type Ink } from '$lib/landing/ramblers/draw';
  import { cueBeats, isTopic, visitBeats, type Box, type Cue, type ExhibitFacts, type Topic } from '$lib/landing/ramblers/exhibits';
  import { HEIGHT, Resident } from '$lib/landing/ramblers/resident';
  import { onSceneryChange, sceneryElements } from '$lib/landing/ramblers/scenery';
  import { loadRamblerPreference, rambler } from '$lib/landing/ramblers/visibility.svelte';
  import { buildWorld, type SceneryRect, type World } from '$lib/landing/ramblers/world';

  /**
   * Coarse flags about the owner's day, from the landing loader; and what the
   * page is showing, read each time he speaks about it.
   */
  let { day, facts = () => ({}) }: { day: DayFlags; facts?: () => ExhibitFacts } = $props();

  // The site's live readings (pulse, weather, time of day), already polled
  // for the header; the rambler only reads them.
  const vitals = getContext<VitalsStore | undefined>('vitals');

  let canvas: HTMLCanvasElement;
  let link: HTMLAnchorElement;

  /**
   * Screen pixels per art pixel: 1.5 where that lands on whole device pixels
   * (3 on a 2x screen), otherwise the nearest whole number of device pixels.
   * About 58px tall on phones and laptops, 78px on a standard monitor.
   */
  function artPixel(dpr: number) {
    const device = Math.max(2, Math.floor(1.5 * dpr + 0.01));
    return device / dpr;
  }

  /**
   * How far below an inline element's box top its tallest glyphs start: the
   * font's ascent minus the text's own, measured with the element's font.
   */
  function glyphInset(el: HTMLElement) {
    const cs = getComputedStyle(el);
    const c = document.createElement('canvas').getContext('2d');
    if (!c) return 0;
    c.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const text = cs.textTransform === 'uppercase' ? (el.textContent ?? '').toUpperCase() : (el.textContent ?? '');
    const m = c.measureText(text);
    return Math.max(0, m.fontBoundingBoxAscent - m.actualBoundingBoxAscent);
  }

  onMount(() => {
    loadRamblerPreference();
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)');
    let P = artPixel(window.devicePixelRatio || 1);
    let resident = new Resident(Math.random, P);
    const ids = new WeakMap<HTMLElement, number>();
    let nextId = 0;
    let world: World | null = null;
    let dirty = true;
    let today = day;
    let ink: Ink = { ink: '#1a1008', paper: '#ede4d4', muted: '#6b6158', font: 'ui-monospace, monospace' };
    let inkAt = -Infinity;
    let moodAt = -Infinity;
    let dayAt = performance.now();

    // What the day, the weather and his pulse make him feel like doing.
    const readMood = () => resident.setMood(moodNow(vitals?.targetState, today));

    // A long visit: re-read the day, and celebrate a flag that flips while he watches.
    const readDay = async () => {
      try {
        const r = await fetch('/api/rambler/day');
        if (!r.ok) return;
        const next = (await r.json()) as DayFlags;
        const better = (next.steps === 'high' && today.steps !== 'high') || (next.exercised && !today.exercised) || (next.mindful && !today.mindful);
        today = next;
        if (better) resident.celebrate();
        moodAt = -Infinity;
      } catch {
        // Offline or blocked: keep the day he started with.
      }
    };

    const readInk = () => {
      const cs = getComputedStyle(document.documentElement);
      const v = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
      ink = { ink: v('--text-primary', ink.ink), paper: v('--bg', ink.paper), muted: v('--text-muted', ink.muted), font: v('--font-mono', ink.font) };
    };

    const rebuild = () => {
      const dprP = artPixel(window.devicePixelRatio || 1);
      if (dprP !== P) {
        // Dragged to a screen of another density: a new man at the new scale.
        P = dprP;
        resident = new Resident(Math.random, P);
        moodAt = -Infinity;
      }
      const rects: SceneryRect[] = [];
      for (const [el, opts] of sceneryElements) {
        if (!ids.has(el)) ids.set(el, nextId++);
        if (opts.text) {
          // One floor per line, along the tops of the letters.
          const lift = glyphInset(el);
          [...el.getClientRects()].forEach((b, i) => {
            if (b.width < 24) return;
            rects.push({ key: 100_000 + ids.get(el)! * 100 + i, x1: b.left + scrollX, x2: b.right + scrollX, y: b.top + lift + scrollY });
          });
          continue;
        }
        const b = el.getBoundingClientRect();
        if (!b.width) continue;
        rects.push({
          key: ids.get(el)!,
          x1: b.left + scrollX,
          x2: b.right + scrollX,
          y: (opts.edge === 'bottom' ? b.bottom : b.top) + scrollY,
          bottom: b.bottom + scrollY,
          spot: opts.spot,
          at: opts.at,
        });
      }
      const pageWidth = document.documentElement.clientWidth;
      // Thresholds scale with his height (36px when they were tuned): he
      // clears a gap a little taller than himself and hops off ledges up to
      // about seven times his height; only deeper than that does he abseil.
      const S = (HEIGHT * P) / 36;
      const opts = { margin: 8 * S, standOff: 8 * S, jump: 52 * S, drop: 260 * S, longest: 700, pageWidth };
      world = rects.length ? buildWorld(rects, opts) : null;
      if (world && world.floors.length) {
        resident.setWorld(world, { asleep: still.matches });
        resident.setExhibits(readExhibits(), (t) => visitBeats(t, facts, said));
      } else world = null;
    };

    // The page's sections, each with the part worth looking at.
    const readExhibits = () => {
      const out: { topic: Topic; box: Box; focus: { x: number; y: number } }[] = [];
      for (const el of document.querySelectorAll<HTMLElement>('[data-rambler]')) {
        const topic = el.dataset.rambler;
        if (!isTopic(topic)) continue;
        const b = el.getBoundingClientRect();
        if (!b.width || !b.height) continue;
        const box = { x1: b.left + scrollX, x2: b.right + scrollX, top: b.top + scrollY, bottom: b.bottom + scrollY };
        const f = el.querySelector<HTMLElement>('[data-rambler-focus]')?.getBoundingClientRect();
        const focus = f?.width
          ? { x: (f.left + f.right) / 2 + scrollX, y: (f.top + f.bottom) / 2 + scrollY }
          : { x: (box.x1 + box.x2) / 2, y: box.top + Math.min(160, (box.bottom - box.top) / 3) };
        out.push({ topic, box, focus });
      }
      return out;
    };

    const markDirty = () => (dirty = true);
    const ro = new ResizeObserver(markDirty);
    ro.observe(document.body);
    // Whether any floor of his is on the screen, or nearly.
    const floors = new Set<Element>();
    const near = new IntersectionObserver((es) => es.forEach((e) => floors[e.isIntersecting ? 'add' : 'delete'](e.target)), { rootMargin: '300px' });
    const watch = () => {
      near.disconnect();
      floors.clear();
      for (const el of sceneryElements.keys()) near.observe(el);
      markDirty();
    };
    watch();
    const offScenery = onSceneryChange(watch);
    still.addEventListener('change', markDirty);

    // Eyes follow a mouse nearby; he waves when it comes close, at most once every eight seconds.
    let lastWave = -Infinity;
    const onPointer = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || rambler.hidden || rail.has || still.matches) return;
      const x = e.clientX + scrollX;
      const y = e.clientY + scrollY;
      const h = resident.height;
      if (Math.abs(x - resident.x) < 240 && Math.abs(y - (resident.y - h / 2)) < 200) resident.lookAt(x);
      if (Math.abs(x - resident.x) < h * 0.35 && y < resident.y + 4 && y > resident.y - h * 1.2 && e.timeStamp - lastWave > 8000) {
        lastWave = e.timeStamp;
        resident.greet();
      }
    };
    window.addEventListener('pointermove', onPointer, { passive: true });

    // "Hold still", wherever on the page it is pressed: the state of the button
    // before the click says which way it is going. On the rail he hears of it himself.
    const onClick = (e: MouseEvent) => {
      const el = (e.target as Element | null)?.closest?.('[data-rambler-cue="hold"]');
      if (!el) return;
      const hold = !el.hasAttribute('data-held');
      resident.freeze(hold, still.matches || rambler.hidden || rail.has ? null : (cueBeats(hold ? 'hold' : 'unhold')[0].say?.() ?? null));
    };
    document.addEventListener('click', onClick, true);
    // Hovering the links about him: once a while each.
    const hovered: Partial<Record<Cue, number>> = {};
    const onOver = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || rambler.hidden || still.matches) return;
      const cue = (e.target as Element | null)?.closest?.('[data-rambler-hover]')?.getAttribute('data-rambler-hover');
      if ((cue === 'tuck' || cue === 'explain') && e.timeStamp - (hovered[cue] ?? -Infinity) > 15_000) {
        hovered[cue] = e.timeStamp;
        resident.react(cueBeats(cue));
      }
    };
    document.addEventListener('pointerover', onOver, { passive: true });
    let wasHidden = rambler.hidden;
    let blank = false;
    let onRail = rail.has;
    // Development only: `rambler.start('mad')` in the console to watch one.
    if (import.meta.env.DEV) Object.defineProperty(window, 'rambler', { configurable: true, get: () => resident });

    posts.doors = () => (rail.has || rambler.hidden || !world || !floors.size || resident.inCar ? null : { x: resident.x - scrollX, y: resident.y - scrollY, P });

    let last = performance.now();
    let wasY = scrollY;
    let raf = requestAnimationFrame(function frame(now) {
      raf = requestAnimationFrame(frame);
      // Half the frames are plenty for him, unless the page is moving under his feet.
      if (now - last < 30 && scrollY === wasY) return;
      wasY = scrollY;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (document.hidden) return;
      // Up his pole, tucked in, or with no floor of his anywhere near: nothing to draw, and nothing drawn again until there is.
      const away = errand.out || rail.has || rambler.hidden || !floors.size;
      if (away && blank) {
        onRail ||= rail.has;
        wasHidden = rambler.hidden;
        return;
      }
      blank = away;
      // Empty, it would still be laid over the whole window in every frame of the page.
      canvas.style.display = away ? 'none' : '';
      const dpr = window.devicePixelRatio || 1;
      const w = Math.round(innerWidth * dpr);
      const h = Math.round(innerHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        dirty = true;
      }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, w, h);
      link.style.display = 'none';
      if (rambler.hidden !== wasHidden) {
        // Brought back from the footer: he says hello.
        if (wasHidden && !still.matches) resident.react(cueBeats('back'));
        wasHidden = rambler.hidden;
      }
      if (away) return;
      if (dirty) {
        dirty = false;
        rebuild();
      }
      if (!world) return;
      if (now - inkAt > 1000) {
        inkAt = now;
        readInk();
      }
      if (now - moodAt > 30_000) {
        moodAt = now;
        readMood();
        const bpm = facts().bpm;
        resident.bpm = typeof bpm === 'number' ? bpm : null;
      }
      if (now - dayAt > 600_000) {
        dayAt = now;
        void readDay();
      }
      resident.setView(scrollY, scrollY + innerHeight);
      if (onRail) {
        // Down off the end of the rail, on that side of the page.
        onRail = false;
        if (!still.matches) resident.dropIn();
      }
      resident.update(still.matches ? 0 : dt);
      ctx.setTransform(dpr, 0, 0, dpr, -scrollX * dpr, -scrollY * dpr);
      const at = drawWorld(ctx, world, resident, P, ink, { left: scrollX, right: scrollX + innerWidth }, dpr);
      if (at) {
        // Never smaller than a comfortable tap target.
        const pad = Math.max(0, (44 - at.w) / 2);
        link.style.display = 'block';
        link.style.transform = `translate(${Math.round(at.x - scrollX - pad)}px, ${Math.round(at.y - scrollY)}px)`;
        link.style.width = `${Math.round(at.w + 2 * pad)}px`;
        link.style.height = `${Math.round(Math.max(44, at.h))}px`;
      }
    });

    return () => {
      posts.doors = null;
      cancelAnimationFrame(raf);
      ro.disconnect();
      near.disconnect();
      offScenery();
      still.removeEventListener('change', markDirty);
      window.removeEventListener('pointermove', onPointer);
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('pointerover', onOver);
    };
  });
</script>

<canvas bind:this={canvas} class="rambler" aria-hidden="true"></canvas>
<a bind:this={link} class="rambler-hit" href="/rambler" tabindex="-1" aria-hidden="true" title="How the rambler works"></a>

<style>
  .rambler {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
    /* Above the page, below the sticky header (30): he walks behind it. */
    z-index: 20;
  }
  .rambler-hit {
    position: fixed;
    top: 0;
    left: 0;
    display: none;
    z-index: 21;
    cursor: pointer;
  }
  @media print {
    .rambler,
    .rambler-hit {
      display: none;
    }
  }
</style>
