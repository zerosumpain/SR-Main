<script lang="ts">
  /**
   * Linework from inside a post: draw something new for the passage the cursor
   * is in, or use a drawing already made, then put it in the post.
   *
   * It stays mounted while shut. A drawing takes a few minutes, and the author
   * should be able to close this, write, and come back to it. Inserting is the
   * caller's: this copies the chosen drawing into the post's own images and
   * hands back its address.
   */
  import { DRAW_MOTIONS, pictureSrc, type DrawingCard, type DrawingRun, type KeepAs } from '$lib/blog/illustrate';

  let {
    postId,
    open,
    passage = '',
    onInsert,
    onUseAsCover,
    onClose,
  }: {
    postId: number;
    open: boolean;
    /** The words the drawing is for. */
    passage?: string;
    onInsert: (item: { url: string; altText: string; caption: string }) => void;
    onUseAsCover: (url: string, alt: string) => void;
    onClose: () => void;
  } = $props();

  const base = $derived(`/api/admin/blog/${postId}/linework`);

  let side = $state<'new' | 'mine'>('new');
  let error = $state('');

  // Drawing something new.
  let ask = $state('');
  let motion = $state<string>(DRAW_MOTIONS[0].key);
  let usePassage = $state(true);
  let asking = $state(false);
  let run = $state<DrawingRun | null>(null);
  const going = $derived(run?.state === 'going');
  const canAsk = $derived(!asking && !going && (ask.trim().length > 0 || (usePassage && passage.length > 0)));

  // Choosing one already made.
  let q = $state('');
  let found = $state<DrawingCard[]>([]);
  let total = $state(0);
  let finding = $state(false);
  let looked = $state(false);

  // The one chosen.
  let chosen = $state<DrawingCard | null>(null);
  let alt = $state('');
  let caption = $state('');
  let as = $state<'moving' | 'still'>('moving');
  let keeping = $state<'' | 'post' | 'cover'>('');

  async function read<T>(work: Promise<Response>): Promise<T> {
    const res = await work.catch(() => null);
    if (!res) throw new Error('The site is not answering. Try again.');
    const body = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok) throw new Error(body.error ?? `It did not work (${res.status}).`);
    return body;
  }
  const post = <T,>(body: unknown) =>
    read<T>(fetch(base, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
  const said = (e: unknown) => (e instanceof Error ? e.message : 'It did not work.');

  async function draw() {
    if (!canAsk) return;
    asking = true;
    error = '';
    try {
      const got = await post<{ run: string }>({ do: 'draw', ask, passage: usePassage ? passage : '', motion });
      run = { run: got.run, href: `/projects/linework/runs/${got.run}`, state: 'going', say: 'Starting', spentUsd: 0, drawings: [] };
    } catch (e) {
      error = said(e);
    } finally {
      asking = false;
    }
  }

  // Follows the drawing until it ends, open or shut. Keyed on the run alone, so
  // each answer does not start another clock.
  const following = $derived(going ? run?.run : undefined);
  $effect(() => {
    const id = following;
    if (!id) return;
    const at = `${base}?run=${encodeURIComponent(id)}`;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const look = async () => {
      let next: DrawingRun | null = null;
      try {
        next = await read<DrawingRun>(fetch(at));
      } catch {
        // A missed answer is not the end of the drawing: ask again.
      }
      if (stopped) return;
      if (next) {
        run = next;
        // Shown at once, unless another is being looked at: then it waits under Draw something new.
        if (next.drawings.length === 1 && !chosen) choose(next.drawings[0]);
        if (next.state !== 'going') return;
      }
      timer = setTimeout(look, 4000);
    };
    timer = setTimeout(look, 1500);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  });

  async function find(more = false) {
    finding = true;
    error = '';
    try {
      const got = await read<{ total: number; drawings: DrawingCard[] }>(
        fetch(`${base}?${new URLSearchParams({ q, offset: String(more ? found.length : 0) })}`),
      );
      found = more ? [...found, ...got.drawings] : got.drawings;
      total = got.total;
      looked = true;
    } catch (e) {
      error = said(e);
    } finally {
      finding = false;
    }
  }

  function show(which: 'new' | 'mine') {
    side = which;
    error = '';
    if (which === 'mine' && !looked) void find();
  }

  function choose(d: DrawingCard) {
    chosen = d;
    alt = d.alt;
    caption = '';
    as = d.moves ? 'moving' : 'still';
    error = '';
  }

  async function keep(where: 'post' | 'cover') {
    if (!chosen || keeping) return;
    keeping = where;
    error = '';
    try {
      // A cover is a PNG: it is also the picture other sites show for a link.
      const kind: KeepAs = where === 'cover' ? 'png' : chosen.moves ? as : 'still';
      const got = await post<{ url: string }>({ do: 'keep', key: chosen.key, version: chosen.version, as: kind, alt });
      if (where === 'cover') onUseAsCover(got.url, alt.trim());
      else onInsert({ url: got.url, altText: alt.trim(), caption: caption.trim() });
      chosen = null;
      side = 'new';
      ask = '';
      onClose();
    } catch (e) {
      error = said(e);
    } finally {
      keeping = '';
    }
  }

  function onKeydown(e: KeyboardEvent) {
    if (!open || e.key !== 'Escape') return;
    e.preventDefault();
    if (chosen) chosen = null;
    else onClose();
  }

  /** Local for the reason MediaLibrary's is: a shared portal strands the overlay on close. */
  function portal(node: HTMLElement) {
    document.body.appendChild(node);
    const back = document.activeElement as HTMLElement | null;
    node.querySelector<HTMLElement>('[role="dialog"]')?.focus();
    return {
      destroy() {
        node.remove();
        back?.focus?.();
      },
    };
  }
</script>

<svelte:window onkeydown={onKeydown} />

{#if open}
  <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
  <div class="lw-ovl" use:portal onclick={(e) => e.target === e.currentTarget && onClose()}>
    <div class="lw-panel" role="dialog" aria-modal="true" aria-label="Draw with Linework" tabindex="-1">
      <div class="lw-hd">
        <h2>{chosen ? chosen.title || 'Your drawing' : 'Draw with Linework'}</h2>
        <button type="button" class="lw-x" onclick={onClose} aria-label="Close">
          <svg width="15" height="15" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M5 5l10 10M15 5L5 15" /></svg>
        </button>
      </div>

      {#if error}<p class="lw-err" role="alert">{error}</p>{/if}

      <div class="lw-body">
        {#if chosen}
          <img class="lw-big" src={pictureSrc(chosen.picture)} alt={chosen.alt} />
          <label class="nm-field">
            <span class="sr-label-tight">What it shows, for a reader who cannot see it</span>
            <textarea class="nm-textarea" rows="2" maxlength="500" bind:value={alt}></textarea>
          </label>
          <label class="nm-field">
            <span class="sr-label-tight">Caption under it, if you want one</span>
            <input class="nm-text-input" maxlength="300" bind:value={caption} />
          </label>
          {#if chosen.moves}
            <div class="lw-picks" role="group" aria-label="Movement">
              <button type="button" class:active={as === 'moving'} aria-pressed={as === 'moving'} onclick={() => (as = 'moving')}>With its movement</button>
              <button type="button" class:active={as === 'still'} aria-pressed={as === 'still'} onclick={() => (as = 'still')}>Still</button>
            </div>
          {/if}
          <div class="lw-row">
            <button class="nm-save-btn" onclick={() => keep('post')} disabled={!!keeping}>{keeping === 'post' ? 'Adding…' : 'Put it in the post'}</button>
            <button class="nm-btn-ghost" onclick={() => keep('cover')} disabled={!!keeping}>{keeping === 'cover' ? 'Making the cover…' : 'Use as the cover'}</button>
            <button class="nm-btn-ghost" onclick={() => (chosen = null)} disabled={!!keeping}>Back</button>
            <a class="lw-link" href={chosen.href} target="_blank" rel="noopener">Change it in Linework</a>
          </div>
        {:else}
          <div class="lw-picks" role="group" aria-label="Where from">
            <button type="button" class:active={side === 'new'} aria-pressed={side === 'new'} onclick={() => show('new')}>Draw something new</button>
            <button type="button" class:active={side === 'mine'} aria-pressed={side === 'mine'} onclick={() => show('mine')}>Use one already made</button>
          </div>

          {#if side === 'new'}
            {#if passage}
              <label class="lw-passage">
                <input type="checkbox" bind:checked={usePassage} />
                <span><strong>For this passage</strong><q>{passage.length > 280 ? `${passage.slice(0, 280).trimEnd()}…` : passage}</q></span>
              </label>
            {/if}
            <label class="nm-field">
              <span class="sr-label-tight">What should it show?</span>
              <textarea class="nm-textarea" rows="3" maxlength="900" bind:value={ask} placeholder={passage && usePassage ? 'Leave this empty and Linework picks the idea out of the passage' : 'How a canal lock lifts a boat uphill'}></textarea>
            </label>
            <div class="lw-picks" role="group" aria-label="Movement">
              {#each DRAW_MOTIONS as m (m.key)}
                <button type="button" class:active={motion === m.key} aria-pressed={motion === m.key} title={m.hint} onclick={() => (motion = m.key)}>{m.label}</button>
              {/each}
              <span class="lw-note">{DRAW_MOTIONS.find((m) => m.key === motion)?.hint}</span>
            </div>
            <div class="lw-row">
              <button class="nm-save-btn" onclick={draw} disabled={!canAsk}>{asking || going ? 'Drawing…' : run ? 'Draw another' : 'Draw it'}</button>
              <span class="lw-note">Takes a few minutes and uses a paid model.</span>
            </div>
            {#if run}
              <div class="lw-run" role="status">
                {#if run.state === 'going'}
                  <p><strong>{run.say}…</strong> You can close this and carry on writing. It stays here until you leave the page, and in Linework after that.</p>
                {:else if run.state === 'ended'}
                  <p><strong>No drawing this time.</strong> {run.say}</p>
                {:else}
                  <p><strong>Drawn.</strong>{run.spentUsd > 0 ? ` It cost $${run.spentUsd.toFixed(2)}.` : ''}</p>
                  <div class="lw-grid sr-grid" data-kind="tiles">
                    {#each run.drawings as d (d.key)}{@render tile(d)}{/each}
                  </div>
                {/if}
                <a class="lw-link" href={run.href} target="_blank" rel="noopener">See it in Linework</a>
              </div>
            {/if}
          {:else}
            <form class="lw-row" onsubmit={(e) => { e.preventDefault(); void find(); }}>
              <input class="nm-text-input lw-q" type="search" bind:value={q} placeholder="Find a drawing" aria-label="Find a drawing" />
              <button class="nm-btn-ghost" disabled={finding}>{finding ? 'Looking…' : 'Find'}</button>
            </form>
            {#if looked && !found.length && !finding}
              <p class="lw-note">{q ? 'Nothing by that name.' : 'There are no drawings yet.'}</p>
            {/if}
            <div class="lw-grid sr-grid" data-kind="tiles">
              {#each found as d (d.key)}{@render tile(d)}{/each}
            </div>
            {#if found.length < total}
              <button class="nm-btn-ghost" onclick={() => find(true)} disabled={finding}>Show more</button>
            {/if}
          {/if}
        {/if}
      </div>
    </div>
  </div>
{/if}

{#snippet tile(d: DrawingCard)}
  <button type="button" class="lw-tile" onclick={() => choose(d)}>
    <img src={pictureSrc(d.picture)} alt="" loading="lazy" />
    <span>{d.title}</span>
    {#if d.moves}<small>Moves</small>{/if}
  </button>
{/snippet}

<style>
  .lw-ovl {
    position: fixed;
    inset: 0;
    background: color-mix(in srgb, var(--chrome-bg) 50%, transparent);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
    z-index: 200;
  }
  /* Opaque on purpose, as the media library's panel is. */
  .lw-panel {
    width: 100%;
    max-width: 920px;
    max-height: min(88vh, 860px);
    display: flex;
    flex-direction: column;
    background: var(--surface-elevated);
    border: 1px solid var(--line-strong);
    padding: 18px 20px 20px;
  }
  .lw-panel:focus {
    outline: none;
  }
  .lw-hd {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
    padding-bottom: 12px;
    border-bottom: 2px solid var(--line-strong);
  }
  .lw-hd h2 {
    font-family: var(--font-display);
    font-size: var(--fs-display-xs);
    font-weight: 400;
    line-height: 1.1;
    margin: 0;
    color: var(--text-primary);
  }
  .lw-x {
    flex: none;
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    background: transparent;
    border: 1px solid var(--line-strong);
    color: var(--text-secondary);
    cursor: pointer;
  }
  .lw-x:hover {
    color: var(--accent-text);
    border-color: var(--accent);
  }
  .lw-body {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding-top: 16px;
  }
  .lw-err {
    margin: 12px 0 0;
    padding: 0.5rem 0.75rem;
    border-left: 3px solid var(--error);
    font-size: var(--fs-body-sm);
    color: var(--text-primary);
  }
  .lw-note {
    margin: 0;
    font-size: var(--fs-body-sm);
    color: var(--text-muted);
  }
  .lw-row,
  .lw-picks {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
  }
  .lw-picks button {
    padding: 0.45rem 0.8rem;
    background: transparent;
    border: 1px solid var(--line-strong);
    font: inherit;
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
    cursor: pointer;
  }
  .lw-picks button:hover {
    border-color: var(--accent);
    color: var(--accent-text);
  }
  .lw-picks button.active {
    background: var(--text-primary);
    border-color: var(--text-primary);
    color: var(--bg);
  }
  .lw-passage {
    display: flex;
    gap: 12px;
    align-items: flex-start;
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
  }
  .lw-passage input {
    margin-top: 0.25em;
  }
  .lw-passage strong {
    display: block;
    color: var(--text-primary);
  }
  .lw-q {
    flex: 1 1 14rem;
    width: auto;
  }
  .lw-link {
    font-size: var(--fs-body-sm);
    color: var(--accent-text);
  }
  .lw-run {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding-top: 14px;
    border-top: 1px solid var(--line-strong);
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
  }
  .lw-run p {
    margin: 0;
  }
  .lw-grid {
    display: grid;
    --layout-tile-min: var(--layout-picture-min);
    gap: 14px;
  }
  .lw-tile {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 0;
    background: none;
    border: 0;
    font: inherit;
    font-size: var(--fs-body-sm);
    text-align: left;
    color: var(--text-primary);
    cursor: pointer;
  }
  .lw-tile img {
    width: 100%;
    aspect-ratio: 16 / 9;
    object-fit: contain;
    border: 1px solid var(--card-border);
    background: var(--fixed-cream);
  }
  .lw-tile:hover img,
  .lw-tile:focus-visible img {
    border-color: var(--accent);
  }
  .lw-tile small {
    color: var(--text-muted);
  }
  .lw-big {
    display: block;
    width: 100%;
    max-height: 46vh;
    object-fit: contain;
    border: 1px solid var(--card-border);
    background: var(--fixed-cream);
  }
</style>
