<script lang="ts">
  // Every surface of the site as one street. A building is a page or a project
  // and a lit window is so many of his visits; a lamp is a service, a phone box
  // an iPhone screen; smoke is something failing. Where nothing counts visits
  // there is an outline, never a dark house. Pointing, tapping or the arrow keys
  // say which is which, and the same figures are in the table further down.
  import { eachWords } from '$lib/now/maths';
  import type { Street } from '$lib/site-review/view';

  let { street }: { street: Street } = $props();

  let pick = $state<number | null>(null);
  /** With nothing picked it reads out the one that most needs reading. */
  const first = $derived(Math.max(0, street.plots.findIndex((p) => p.smoke)));
  const on = $derived(pick ?? first);
  const here = $derived(street.plots[on]);
  let row = $state<HTMLElement>();
  // A finger's first press on a building reads it out; a second one goes there.
  let armed = true;

  function keys(e: KeyboardEvent) {
    const to = { ArrowLeft: on - 1, ArrowUp: on - 1, ArrowRight: on + 1, ArrowDown: on + 1, Home: 0, End: street.plots.length - 1 }[e.key];
    if (to === undefined || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    pick = Math.min(street.plots.length - 1, Math.max(0, to));
    row?.querySelectorAll<HTMLElement>('.plot')[pick]?.focus();
  }
  const down = (e: PointerEvent, i: number) => {
    armed = e.pointerType === 'mouse' || pick === i;
    pick = i;
  };
  const go = (e: MouseEvent) => {
    if (!armed) e.preventDefault();
    armed = true;
  };
</script>

{#snippet drawn(p: Street['plots'][number])}
  {#if p.smoke}<span class="smoke"><i></i><i></i><i></i></span>{/if}
  {#if p.kind === 'service'}<span class="lamp" class:out={p.smoke}></span>
  {:else if p.kind === 'phone'}<span class="box"></span>
  {:else if !p.counted}<span class="gap"></span>
  {:else}
    <span class="house" class:pitched={p.kind === 'project'} class:dark={!p.lit} style="--c: {p.cols}">
      <!-- Lit from the ground up. -->
      {#each { length: p.cols * p.floors } as _, w (w)}<i class:lit={p.cols * p.floors - w <= p.lit}></i>{/each}
    </span>
  {/if}
{/snippet}

<div class="street">
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <ul style="--units: {street.units}" bind:this={row} onkeydown={keys} onpointerleave={(e) => e.pointerType === 'mouse' && (pick = null)}>
    {#each street.plots as p, i (p.id)}
      <li style="--i: {i}">
        <svelte:element
          this={p.href ? 'a' : 'span'}
          class="plot"
          class:on={i === on}
          href={p.href ?? undefined}
          role={p.href ? undefined : 'img'}
          data-sveltekit-reload={p.href ? '' : undefined}
          aria-label="{p.title}. {p.say}"
          tabindex={i === on ? 0 : -1}
          onfocus={() => (pick = i)}
          onpointerenter={(e: PointerEvent) => e.pointerType === 'mouse' && (pick = i)}
          onpointerdown={(e: PointerEvent) => down(e, i)}
          onclick={go}
        >{@render drawn(p)}</svelte:element>
      </li>
    {/each}
  </ul>
  {#if here}
    <p class="read" aria-hidden="true"><b>{here.title}</b> <span>{here.say}</span>{#if here.href}<a href={here.href} data-sveltekit-reload tabindex="-1">Open it</a>{/if}</p>
  {/if}
</div>
<ul class="key">
  <li><i class="k lit"></i>{eachWords('lit window', street.per, 'visit from you', 'visits from you')}</li>
  <li><i class="k"></i>You did not go in</li>
  <li><i class="k none"></i>Nothing counts visits</li>
  <li><span class="smoke small"><i></i><i></i><i></i></span>Something is failing</li>
  <li class="how"><span class="point">Point at one, or use the arrow keys</span><span class="tap">Tap one to see what it is, and again to open it</span></li>
</ul>

<style>
  ul { list-style: none; margin: 0; padding: 0; }
  /* The unit is whatever makes the street fill so many rows: two at a desk, six on a phone. The 4% is
     the slack a row needs to break before it is full; what is left is shared out between the plots. */
  .street { --rows: 2; --lit: var(--c-orange); --wall: var(--c-cream); --road: var(--c-deep); }
  .street > ul { --u: min(24px, calc(var(--rows) * 96cqi / var(--units))); display: flex; flex-wrap: wrap; align-items: flex-end; }
  .street li { flex: 1 0 auto; display: flex; justify-content: center; align-items: flex-end; border-bottom: 6px solid var(--road); }
  .plot { position: relative; display: block; padding: calc(var(--u) * 2.4) calc(var(--u) * 0.2) 0; outline-offset: -2px; transform-origin: 50% 100%; animation: rise 0.5s cubic-bezier(0.2, 0.9, 0.3, 1.2) backwards; animation-delay: calc(var(--i) * 7ms); }
  .plot::after { content: ''; position: absolute; left: 50%; bottom: -6px; width: 0; height: 6px; background: var(--c-orange); translate: -50% 0; transition: width 0.12s; }
  .plot.on::after { width: 100%; }
  .house { position: relative; display: grid; grid-template-columns: repeat(var(--c), calc(var(--u) * 0.5)); grid-auto-rows: calc(var(--u) * 0.6); gap: calc(var(--u) * 0.4) calc(var(--u) * 0.5); padding: calc(var(--u) * 0.45) calc(var(--u) * 0.5) calc(var(--u) * 1.25); background: var(--wall); }
  .pitched { --wall: var(--c-pale); }
  .pitched::before { content: ''; position: absolute; inset: auto 0 calc(100% - 1px); height: calc(var(--u) * 0.85); background: var(--wall); clip-path: polygon(50% 0, 100% 100%, 0 100%); }
  .house::after { content: ''; position: absolute; left: 50%; bottom: 0; translate: -50% 0; width: calc(var(--u) * 0.5); height: calc(var(--u) * 0.8); background: var(--c-deep); }
  .house i { background: var(--c-deep); }
  .house i.lit { background: var(--lit); }
  .dark { background: color-mix(in srgb, var(--wall) 46%, var(--p-ground)); }
  .dark::before { background: color-mix(in srgb, var(--wall) 46%, var(--p-ground)); }
  .gap { display: block; box-sizing: border-box; width: calc(var(--u) * 1.7); height: calc(var(--u) * 2.3); border: 2px dashed var(--c-cream); border-bottom: 0; }
  .lamp { position: relative; display: block; width: calc(var(--u) * 0.9); height: calc(var(--u) * 3.6); background: linear-gradient(var(--c-cream), var(--c-cream)) 50% 100% / 3px 78% no-repeat; }
  .lamp::before { content: ''; position: absolute; inset: 0 0 auto; aspect-ratio: 1; border-radius: 50%; background: var(--c-paper); }
  .lamp.out::before { background: var(--p-ground); box-shadow: inset 0 0 0 2px var(--c-cream); }
  .box { display: block; width: calc(var(--u) * 1.1); height: calc(var(--u) * 2.1); background: var(--c-burnt); border: calc(var(--u) * 0.2) solid var(--c-burnt); border-bottom-width: calc(var(--u) * 0.7); box-sizing: border-box; box-shadow: inset 0 0 0 calc(var(--u) * 0.6) var(--c-paper); }
  .smoke { position: absolute; left: 50%; bottom: 100%; width: calc(var(--u) * 1.6); height: calc(var(--u) * 2.2); margin-bottom: calc(var(--u) * -2.3); }
  .smoke i { position: absolute; border-radius: 50%; background: var(--c-paper); width: 42%; aspect-ratio: 1; left: 0; bottom: 0; animation: drift 1.6s ease-out 2 backwards; }
  .smoke i:nth-child(2) { width: 58%; left: 22%; bottom: 30%; animation-delay: 0.2s; }
  .smoke i:nth-child(3) { width: 34%; left: 70%; bottom: 72%; animation-delay: 0.4s; }
  .read { min-height: 3.2em; margin: 14px 0 0; font-size: var(--fs-body-lg); line-height: 1.4; }
  .read b { margin-right: 6px; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-num-md); letter-spacing: -0.03em; }
  .read a { margin-left: 10px; color: inherit; font-weight: 600; text-underline-offset: 0.2em; }
  .key { display: flex; flex-wrap: wrap; gap: 8px 26px; font-size: var(--fs-body-sm); }
  .key li { display: flex; align-items: center; gap: 9px; }
  .k { flex: none; width: 13px; height: 15px; background: var(--c-deep); outline: 4px solid color-mix(in srgb, var(--c-cream) 46%, var(--p-ground)); outline-offset: 0; margin: 0 4px; }
  .k.lit { background: var(--c-orange); outline-color: var(--c-cream); }
  .k.none { background: none; outline: 2px dashed var(--c-cream); }
  .small { position: relative; left: auto; bottom: auto; margin: 0; width: 20px; height: 24px; }
  .small i { animation: none; }
  .how { color: var(--p-soft); }
  .tap { display: none; }
  @container (max-width: 1000px) { .street { --rows: 3; } }
  @container (max-width: 640px) { .street { --rows: 6; } }
  @media (hover: none) { .point { display: none; } .tap { display: inline; } }
  @keyframes rise { from { transform: scaleY(0); } }
  @keyframes drift { from { transform: translateY(90%) scale(0.3); opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { .plot, .smoke i { animation: none; } }
</style>
