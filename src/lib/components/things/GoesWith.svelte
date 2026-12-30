<script lang="ts">
  // At the foot of a page about one thing (a trip, a piece of research): what in
  // the rest of the owner's things goes with it, and why. The graph is
  // SR-Jkai-Core's ($lib/nav/things). Quiet when there is nothing, when the
  // reader is not the owner, or when Core is away: the page is whole without it.
  import { KIND_WORD, aboutThing, connectionsHref, isAway, thingHref, whenOf, type About } from '$lib/nav/things';

  /** `<kind>:<id>`, as the graph has it. */
  let { of }: { of: string } = $props();
  let got = $state.raw<About | null>(null);

  $effect(() => {
    const stop = new AbortController();
    got = null;
    void aboutThing(of, { signal: stop.signal }).then((r) => {
      if (!stop.signal.aborted && r.ok) got = r.data;
    });
    return () => stop.abort();
  });
  const names = $derived((got?.ties ?? []).filter((t) => t.group !== 'thing').slice(0, 8));
</script>

{#if got && (got.with.length || names.length)}
  <section class="gw" aria-labelledby="gw-h">
    <div class="hd">
      <h2 id="gw-h">Goes with</h2>
      <a href={connectionsHref({ about: of })} data-sveltekit-reload>See it on the graph</a>
    </div>
    {#if got.with.length}
      <ul>
        {#each got.with as t (t.ref)}
          {@const href = thingHref(t)}
          <li>
            <span class="kind">{KIND_WORD[t.kind]}</span>
            <span><a {href} data-sveltekit-reload target={isAway(href) ? '_blank' : undefined} rel={isAway(href) ? 'noopener' : undefined}>{t.title}</a><small>{[whenOf(t), t.why].filter(Boolean).join(', ')}</small></span>
          </li>
        {/each}
      </ul>
    {/if}
    {#if names.length}<p>In it: {#each names as n, i (n.id)}{i ? ', ' : ''}<a href={connectionsHref({ about: n.id })} data-sveltekit-reload>{n.label}</a>{/each}</p>{/if}
  </section>
{/if}

<style>
  .gw { box-sizing: border-box; width: 100%; padding: clamp(22px, 4vw, 44px) var(--page-gutter, clamp(16px, 4vw, 48px)); }
  .hd { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 6px 18px; margin-bottom: 8px; }
  h2 { margin: 0; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-num-md); letter-spacing: -0.04em; }
  ul { margin: 0; padding: 0; list-style: none; border-top: 1px solid var(--line-strong); }
  li { display: grid; grid-template-columns: 104px minmax(0, 1fr); gap: 14px; padding: 10px 0; border-bottom: 1px solid var(--line-hair); }
  .kind, small { font-size: var(--fs-label); color: var(--text-secondary); }
  small { display: block; margin-top: 2px; }
  a { color: var(--text-primary); font-size: var(--fs-body-sm); text-decoration-color: var(--line-strong); text-underline-offset: 3px; overflow-wrap: anywhere; }
  li a { font-weight: 600; text-decoration: none; }
  a:hover { text-decoration: underline; }
  a:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  p { margin: 12px 0 0; font-size: var(--fs-body-sm); line-height: 1.7; }
  @media (max-width: 760px) { li { grid-template-columns: minmax(0, 1fr); gap: 2px; } }
</style>
