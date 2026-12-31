<script lang="ts">
  /**
   * "Quotas" on every jkai bar: what is left of everything with a limit, kept
   * fresh by itself. SR-Main reads it all (`$lib/jkai/quotas` says how); this
   * asks once a minute for the figure on the bar, and four times that while open.
   *
   * A bar shows what is LEFT, so it empties as a battery does. The owner's only:
   * whoever draws it says so.
   */
  import { onMount, type Snippet } from 'svelte';
  import { QUOTAS_URL, startsAgain, toWatch, type Quota, type Quotas } from '$lib/jkai/quotas';

  let { extra }: { /** Rows of the bar's own, under the quotas. */ extra?: Snippet } = $props();

  const OPEN_MS = 15_000;
  const SHUT_MS = 60_000;

  let quotas = $state.raw<Quotas | null>(null);
  let failed = $state(false);
  let now = $state(Date.now());
  let open = $state(false);
  let root = $state<HTMLDivElement>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let reading: Promise<void> | null = null;
  let gone = false;

  const watch = $derived(toWatch(quotas));
  const left = $derived(quotas?.left ?? null);

  async function read(): Promise<void> {
    try {
      const res = await fetch(QUOTAS_URL, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(12_000) });
      if (!res.ok) throw new Error(String(res.status));
      quotas = (await res.json()) as Quotas;
      failed = false;
    } catch {
      // What was last read stays, with its time.
      failed = true;
    }
    now = Date.now();
  }

  function refresh(): void {
    clearTimeout(timer);
    if (gone || document.visibilityState !== 'visible') return;
    reading ??= read().finally(() => {
      reading = null;
      if (!gone) timer = setTimeout(refresh, open ? OPEN_MS : SHUT_MS);
    });
  }

  function toggle(): void {
    open = !open;
    if (open) refresh();
  }

  onMount(() => {
    refresh();
    document.addEventListener('visibilitychange', refresh);
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', refresh);
      clearTimeout(timer);
    };
  });

  $effect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') open = false;
    };
    const onPress = (e: PointerEvent) => {
      if (!root?.contains(e.target as Node)) open = false;
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onPress, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onPress, true);
    };
  });

  const width = (used: number) => `${Math.max(0, Math.min(100, 100 - used))}%`;
  const time = (at: number) => new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const under = (q: Quota) => [startsAgain(q.resetAt, now), q.note].filter(Boolean).join('. ');
</script>

{#snippet bar(q: Quota)}
  {#if q.used !== null}<span class="track" data-tone={q.tone} aria-hidden="true"><span style:width={width(q.used)}></span></span>{/if}
{/snippet}

<div class="quotas" bind:this={root}>
  <button type="button" class="nav-tool face" aria-expanded={open} aria-controls="jk-quotas" onclick={toggle}>
    <span>Quotas</span>
    <!-- An empty bar would say there is none left. -->
    {#if left !== null}
      <span class="meter" role="img" aria-label="{left}% of thinking left"><span style:width="{Math.max(0, Math.min(100, left))}%"></span></span>
    {/if}
    {#if watch.length}<span class="mark">{watch.length}<span class="sr-only"> to watch</span></span>{/if}
  </button>

  {#if open}
    <div class="panel" id="jk-quotas" role="region" aria-label="Quotas and capacity">
      {#if quotas}
        {#if watch.length}<p class="watch"><strong>To watch:</strong> {watch.join(', ')}.</p>{/if}
        {#each quotas.groups as group (group.name)}
          <section>
            <h3><a href={group.href}>{group.name}</a></h3>
            {#each group.rows as row (row.name)}
              <div class="row">
                <div class="line" data-tone={row.tone}><span>{row.name}</span>{#if row.left}<strong>{row.left}</strong>{/if}</div>
                {@render bar(row)}
                {#if row.parts}
                  <div class="parts">
                    {#each row.parts as part (part.name)}
                      <div class="part" data-tone={part.tone}>
                        <span>{part.name}</span>
                        {@render bar(part)}
                        <strong>{part.left}</strong>
                      </div>
                    {/each}
                  </div>
                {/if}
                {#if under(row)}<p>{under(row)}</p>{/if}
              </div>
            {/each}
          </section>
        {/each}
        {#if quotas.missing.length}<p class="foot">Could not be read: {quotas.missing.join(', ')}.</p>{/if}
        <p class="foot">{failed ? 'The site did not answer just now. This was read' : 'Read'} at {time(quotas.at)}. It keeps itself up to date.</p>
      {:else}
        <p>{failed ? 'This could not be read just now.' : 'Reading…'}</p>
      {/if}
      {@render extra?.()}
    </div>
  {/if}
</div>

<style>
  .quotas {
    position: relative;
    display: flex;
    flex: none;
  }
  /* On the site's bar `nav-tool` dresses it; jkai's own bar is taller and quieter. */
  .face {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
    padding: 0 20px;
    border: 0;
    background: none;
    color: var(--on-ink-80);
    font: 400 var(--fs-body-sm) / 1.3 var(--font-body);
    cursor: pointer;
  }
  .face:hover,
  .face[aria-expanded='true'] {
    background: var(--on-ink-12);
    color: var(--chrome-ink);
  }
  .meter {
    display: block;
    width: 72px;
    height: 12px;
    background: var(--on-ink-16);
  }
  .meter span {
    display: block;
    height: 100%;
    background: var(--c-pale);
  }
  .mark {
    min-width: 1.6em;
    padding: 0.2em 0;
    background: var(--c-orange);
    color: var(--c-ink);
    font-weight: 700;
    line-height: 1.2;
    text-align: center;
  }
  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }

  /* A slab of the bar's own cream, as the site's other menus are. */
  .panel {
    position: absolute;
    top: 100%;
    right: 0;
    z-index: 50;
    box-sizing: border-box;
    width: min(420px, 100vw);
    max-height: calc(100dvh - 120px);
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 14px 18px;
    background: var(--chrome-ink);
    color: var(--chrome-bg);
    font: 400 var(--fs-body-sm) / 1.4 var(--font-body);
    letter-spacing: 0;
    text-align: left;
    white-space: normal;
  }
  .panel p {
    margin: 0;
  }
  .panel .watch {
    margin: 0 0 14px;
    padding: 8px 10px;
    background: var(--c-orange);
    color: var(--c-ink);
  }
  section + section {
    margin-top: 16px;
  }
  h3 {
    margin: 0 0 6px;
    font: var(--font-display-weight, 800) var(--fs-body) / 1.2 var(--font-display);
    letter-spacing: -0.02em;
  }
  h3 a {
    color: inherit;
    text-decoration: none;
  }
  h3 a:hover {
    text-decoration: underline;
  }
  .row {
    padding: 6px 0;
  }
  .row p {
    font-size: var(--fs-label);
  }
  .line {
    display: flex;
    justify-content: space-between;
    gap: 12px;
  }
  .line strong,
  .part strong {
    font-variant-numeric: tabular-nums;
  }
  .track {
    display: block;
    height: 8px;
    margin: 4px 0;
    background: color-mix(in srgb, currentColor 18%, transparent);
  }
  .track span {
    display: block;
    height: 100%;
    background: currentColor;
  }
  .track[data-tone='watch'] span {
    background: var(--c-orange);
  }
  /* Nothing left to draw, so the empty bar says it. */
  .track[data-tone='out'] {
    background: var(--c-orange);
  }
  .track[data-tone='out'] span {
    background: currentColor;
  }
  .parts {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 12px;
    font-size: var(--fs-label);
  }
  .part strong {
    display: block;
  }
  .panel .foot {
    margin-top: 12px;
    font-size: var(--fs-label);
  }
  .panel :focus-visible {
    outline: 3px solid currentColor;
    outline-offset: 2px;
  }

  @media (max-width: 1040px) {
    .face {
      gap: 8px;
      padding: 0 12px;
    }
    .meter {
      width: 44px;
    }
  }
  @media (max-width: 799px) {
    .panel {
      position: fixed;
      top: calc(var(--site-nav-height, 60px) + env(safe-area-inset-top));
      left: 0;
      right: 0;
      width: auto;
    }
  }
</style>
