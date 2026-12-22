<script lang="ts">
  // The middle of the studio: the page itself, at any width, once or side by
  // side (dark with light, three screens, or two designs). Frames scroll
  // together, and the one being held leads.
  import { onMount, untrack } from 'svelte';
  import { measurePage, measureSettings } from '$lib/design/score';
  import StudioFrame from './StudioFrame.svelte';
  import type { Tickets } from './tickets';
  import { DEVICES, WIDTH, useStudio, type DesignRef } from './studio.svelte';

  interface Props {
    tickets: Tickets;
    onkey: (e: KeyboardEvent) => void;
    ondropfile: (e: DragEvent) => void;
    ondark: (dark: boolean) => void;
  }
  let { tickets, onkey, ondropfile, ondark }: Props = $props();
  const studio = useStudio();

  let mounted = $state(false);
  onMount(() => {
    mounted = true;
  });
  let boxW = $state(0);
  let boxH = $state(0);

  interface Shown {
    key: string;
    ref: DesignRef;
    width: number;
    ground: 'page' | 'night' | 'day';
    label: string;
    side?: 'left' | 'right';
  }
  // The draft's frame keeps its key from view to view, so the page in it is not loaded again.
  const frames = $derived.by<Shown[]>(() => {
    const { width, ground } = studio;
    if (studio.view === 'both')
      return [
        { key: 'main', ref: 'draft', width, ground: 'night', label: 'Dark' },
        { key: 'other', ref: 'draft', width, ground: 'day', label: 'Light' },
      ];
    if (studio.view === 'widths') return DEVICES.map((d, i) => ({ key: i ? d.id : 'main', ref: 'draft', width: d.w, ground, label: d.label }));
    if (studio.view === 'designs') {
      const mainLeft = studio.left === 'draft' && studio.right !== 'draft';
      return [
        { key: mainLeft ? 'main' : 'other', ref: studio.left, width, ground, label: studio.nameOfDesign(studio.left), side: 'left' },
        { key: mainLeft ? 'other' : 'main', ref: studio.right, width, ground, label: studio.nameOfDesign(studio.right), side: 'right' },
      ];
    }
    return [{ key: 'main', ref: 'draft', width, ground, label: studio.peek ? 'On the site now' : 'Your draft' }];
  });

  const PAD = 16;
  const GAP = 16;
  const CAPTION = 34;
  const fitted = $derived.by(() => {
    const wide = frames.reduce((a, f) => a + f.width, 0);
    const room = boxW - 2 * PAD - GAP * (frames.length - 1);
    return Math.max(0.1, Math.min(1, room / wide));
  });
  // While the edge is dragged the size on screen holds still, or the edge would run from the pointer.
  let held = $state<number | null>(null);
  const scale = $derived(held ?? (studio.zoom === 'fit' ? fitted : studio.zoom));
  /** As tall as the stage, and no taller than the device it stands for. */
  const heightOf = (width: number) => {
    const room = Math.max(200, boxH - 2 * PAD - (frames.length > 1 ? CAPTION : 0)) / scale;
    const device = width <= 500 ? 844 : width <= 900 ? 1180 : Infinity;
    return Math.round(Math.min(room, device));
  };
  $effect(() => {
    studio.shownAt = scale;
  });

  // ——— the edge ———

  let start: { x: number; width: number; scale: number } | null = null;
  function grab(e: PointerEvent) {
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    start = { x: e.clientX, width: studio.width, scale };
    held = scale;
  }
  const put = (w: number) => (studio.width = Math.round(Math.max(WIDTH.min, Math.min(WIDTH.max, w))));
  function drag(e: PointerEvent) {
    // The page is centred, so its edge moves half as far as its width.
    if (start) put(start.width + (2 * (e.clientX - start.x)) / start.scale);
  }
  function drop() {
    start = null;
    held = null;
  }
  function nudge(e: KeyboardEvent) {
    const by = { ArrowLeft: -10, ArrowDown: -10, ArrowRight: 10, ArrowUp: 10, PageUp: 100, PageDown: -100 }[e.key];
    if (e.key === 'Home') put(WIDTH.min);
    else if (e.key === 'End') put(WIDTH.max);
    else if (by) put(studio.width + by);
    else return;
    e.preventDefault();
    e.stopPropagation();
  }

  // ——— scrolling together ———

  const made = $state<Record<string, StudioFrame | undefined>>({});
  let leader = 'main';
  function scrolled(key: string, share: number) {
    if (key !== leader) return;
    for (const f of frames) if (f.key !== key) made[f.key]?.scrollTo(share);
  }
  /** A frame that has just loaded goes to where the others are, and again once it has drawn what it fetches. */
  function joined(key: string) {
    if (!frames.some((f) => f.key === leader)) leader = 'main';
    const meet = () => {
      if (key !== leader) made[key]?.scrollTo(made[leader]?.scrolled() ?? 0);
      else for (const f of frames) if (f.key !== key) made[f.key]?.scrollTo(made[key]?.scrolled() ?? 0);
    };
    if (frames.length < 2) return;
    for (const ms of [0, 400, 1400]) later.push(setTimeout(meet, ms));
  }
  let later: ReturnType<typeof setTimeout>[] = [];
  onMount(() => () => later.forEach(clearTimeout));

  // ——— what the page answers to ———
  //
  // Once per page and width, after it has drawn what it fetches, and only while
  // a section that says so is open: trying every setting is real work.

  const doc = $derived(studio.doc);
  let arrived = $state(0);
  $effect(() => {
    void [doc, arrived, studio.width];
    untrack(() => {
      studio.tried = {};
      studio.score = null;
      studio.marked = [];
    });
  });
  const trying = $derived(studio.section === 'type' || studio.section === 'shape' || studio.section === 'space' ? studio.section : null);
  $effect(() => {
    const d = doc;
    void [arrived, studio.width];
    const section = trying;
    if (!d || !section || untrack(() => studio.tried[section])) return;
    let live = true;
    const still = () => live && !!d.defaultView && made.main?.doc() === d;
    const t = setTimeout(async () => {
      const moves = await measureSettings(d, still, section);
      if (moves && still()) studio.tried = { ...studio.tried, [section]: moves };
    }, 600);
    return () => {
      live = false;
      clearTimeout(t);
    };
  });
  const checking = $derived(studio.section === 'check');
  $effect(() => {
    const d = doc;
    void arrived;
    void studio.width;
    if (!d || !checking) return;
    let live = true;
    const still = () => live && made.main?.doc() === d;
    const t = setTimeout(async () => {
      const score = await measurePage(d, still);
      if (!score || !still()) return;
      studio.score = score;
    }, 700);
    return () => {
      live = false;
      clearTimeout(t);
    };
  });

  const choices = $derived(['live', 'draft', 'original', ...studio.data.versions.map((v) => v.id)]);
</script>

<div class="stage" bind:clientWidth={boxW} bind:clientHeight={boxH}>
  {#if mounted && boxW}
    <div class="frames" style="--pad: {PAD}px; --gap: {GAP}px">
      {#each frames as f (f.key)}
        <figure>
          {#if frames.length > 1}
            <figcaption>
              {#if f.side}
                <select aria-label="Design on the {f.side}" value={f.ref} onchange={(e) => (studio[f.side!] = e.currentTarget.value)}>
                  {#each choices as c (c)}<option value={c}>{studio.nameOfDesign(c)}</option>{/each}
                </select>
              {:else}
                {f.label}{#if studio.view === 'widths'} <span>{f.width}</span>{/if}
              {/if}
            </figcaption>
          {/if}
          <StudioFrame
            bind:this={made[f.key]}
            design={studio.designOf(f.ref)}
            width={f.width}
            height={heightOf(f.width)}
            {scale}
            ground={f.ground}
            label={f.label}
            {tickets}
            main={f.key === 'main'}
            {onkey}
            {ondropfile}
            onheld={() => {
              leader = f.key;
              studio.touched++;
            }}
            onscrolled={(share) => scrolled(f.key, share)}
            ondark={f.key === 'main' ? ondark : undefined}
            onready={(d) => {
              joined(f.key);
              if (f.key !== 'main') return;
              studio.doc = d;
              arrived++;
            }}
          />
        </figure>
      {/each}
      {#if studio.view === 'one'}
        <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions (a slider, drawn as the page's edge) -->
        <div
          class="edge"
          role="slider"
          tabindex="0"
          aria-label="Width of the page"
          aria-valuemin={WIDTH.min}
          aria-valuemax={WIDTH.max}
          aria-valuenow={studio.width}
          aria-valuetext="{studio.width} pixels"
          title="Drag to change the width"
          onpointerdown={grab}
          onpointermove={drag}
          onpointerup={drop}
          onpointercancel={drop}
          onkeydown={nudge}
        >
          {#if held !== null}<output>{studio.width}</output>{/if}
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .stage {
    height: 100%;
    overflow: auto;
    background: var(--bg-section);
  }
  .frames {
    display: flex;
    justify-content: center;
    align-items: flex-start;
    gap: var(--gap);
    width: max-content;
    min-width: 100%;
    box-sizing: border-box;
    padding: var(--pad);
  }
  figure {
    margin: 0;
  }
  figcaption {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 34px;
    font-size: var(--fs-label);
    font-weight: 600;
  }
  figcaption span {
    font-family: var(--font-mono);
    font-weight: 400;
    color: var(--text-muted);
  }
  select {
    max-width: 100%;
    padding: 3px 6px;
    font: inherit;
    color: inherit;
    background: var(--bg);
    border: 1px solid var(--line-strong);
    border-radius: 0;
  }
  .edge {
    position: relative;
    align-self: stretch;
    width: 14px;
    margin-left: calc(-1 * var(--gap));
    cursor: ew-resize;
    touch-action: none;
  }
  .edge::after {
    content: '';
    position: absolute;
    left: 5px;
    top: calc(50% - 28px);
    width: 4px;
    height: 56px;
    background: var(--text-ghost);
  }
  .edge:hover::after,
  .edge:focus-visible::after {
    background: var(--accent);
  }
  output {
    position: absolute;
    right: 18px;
    top: calc(50% - 14px);
    padding: 4px 10px;
    font-family: var(--font-mono);
    font-size: var(--fs-label);
    color: var(--bg);
    background: var(--text-primary);
  }
  @media (max-width: 899px) {
    .edge {
      display: none;
    }
  }
</style>
