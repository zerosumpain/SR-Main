<script lang="ts">
  // What this research is tied to: Drive's graph with the run in the middle, the
  // same in words beside it, then other research and the rest of the site, each
  // with the reason, and a way to put a wrong one aside.
  import { onMount, untrack } from 'svelte';
  import ConnectionGraph from '$lib/components/things/ConnectionGraph.svelte';
  import { connectionsHref, isAway } from '$lib/nav/things';
  import { GraphWalk, idOf, labelOf, tieOf } from '$lib/things-graph/graph-walk.svelte';
  import { PHONE_REACH } from '$lib/things-graph/graph';
  import { LINK_GROUP } from '$lib/things-graph/groups';
  import { runAsker, type RunAsker } from '$lib/things-graph/run-asker';
  import type { RelatedRun } from '$lib/research/links.server';
  import type { ResearchLink } from '$lib/db/schema';
  import { send } from './send';
  import type { ViewProps } from './view';

  let { run, owner, go, refresh, openSource }: ViewProps = $props();

  // ——— the graph ———
  let walk = $state.raw<GraphWalk | null>(null);
  // Not drawn from, so not state: what it says is read after each answer.
  let asker = null as RunAsker | null;
  let drawnFrom = $state('');
  let listed = $state(12);

  /** What the graph is made from, so a live run can offer to draw it again. */
  const signature = $derived(`${run.counts.sources} ${run.counts.findings} ${run.connections.map((c) => c.id).join()}`);
  const runId = $derived(run.id);

  async function draw() {
    asker = runAsker({ runId: run.id, outside: owner });
    const next = new GraphWalk(asker, window.innerWidth < 560 ? PHONE_REACH : Infinity);
    walk = next;
    drawnFrom = signature;
    listed = 12;
    await next.startAt(`research:${run.id}`);
  }

  $effect(() => {
    void runId;
    untrack(() => void draw());
  });
  // Nothing around the middle yet: fill it in as soon as there is something.
  $effect(() => {
    const now = signature;
    untrack(() => {
      if (walk && !walk.busy && walk.graph?.nodes.length === 1 && now !== drawnFrom) void draw();
    });
  });

  const graph = $derived(walk?.graph ?? null);
  const picked = $derived(new Set(walk?.picked.map((p) => p.id) ?? []));
  const current = $derived(walk?.current ?? null);
  const subject = $derived(current ? labelOf(current) : run.topic);
  const atRoot = $derived(!current || idOf(current) === walk?.start);
  /** Only the research itself: nothing to draw yet. */
  const bare = $derived(!!graph && graph.nodes.length === 1);
  const ties = $derived((current?.ties ?? []).filter((t) => t.id !== (current ? idOf(current) : '')));
  const problem = $derived(walk?.problem ? (asker?.said ?? walk.problem) : null);
  // `away` is read whenever an answer lands.
  const away = $derived.by(() => (void walk?.current, void walk?.busy, asker?.away ?? false));
  const elsewhere = $derived.by(() => (current?.name ? (asker?.outsideName(current.name.id) ?? null) : null));

  const source = $derived(current?.thing?.ref.startsWith('article:') ? (run.sources.find((s) => `article:${s.id}` === current.thing!.ref) ?? null) : null);
  const openHref = $derived.by(() => {
    const t = current?.thing;
    if (!t || atRoot || source) return null;
    return t.href ?? run.connections.find((c) => `${c.toKind}:${c.toRef}` === t.ref)?.href ?? (owner ? connectionsHref({ about: t.ref }) : null);
  });
  const mentions = $derived.by(() => {
    const name = current?.name?.name.toLowerCase();
    return name ? run.findings.filter((f) => !f.dismissed && f.content.toLowerCase().includes(name)).slice(0, 4) : [];
  });

  function pick(id: string) {
    listed = 12;
    const tie = current?.ties.find((t) => t.id === id);
    void walk?.press(id, tie ? tieOf(tie) : undefined);
  }
  /** From the words: always turn to it, never let it go. */
  function show(id: string) {
    if (picked.has(id)) walk?.letGo(id);
    pick(id);
  }

  // ——— other research, and the rest of the site ———
  let runs = $state.raw<RelatedRun[] | null>(null);
  let dismissed = $state.raw<ResearchLink[]>([]);
  let loadError = $state('');
  let saving = $state('');
  let failed = $state.raw<{ key: string; text: string } | null>(null);
  let undo = $state.raw<{ id: string; title: string } | null>(null);

  const things = $derived(run.connections.filter((c) => c.toKind !== 'research'));
  const KIND: Record<string, string> = { trip: 'Trip', blog: 'Blog post', project: 'Project', news: 'Saved story', file: 'File in Drive', page: 'Page', research: 'Research' };

  let asked = 0;
  async function load() {
    const mine = ++asked;
    const sent = await send(`/api/research/${run.id}/connections`);
    if (mine !== asked) return;
    loadError = sent.ok ? '' : sent.error;
    if (sent.ok) ({ runs, dismissed } = sent.data as { runs: RelatedRun[]; dismissed: ResearchLink[] });
  }
  const linkKey = $derived(`${run.id} ${run.connections.map((c) => c.id).join()}`);
  $effect(() => {
    void linkKey;
    untrack(() => void load());
  });

  async function patch(body: Record<string, string>) {
    const sent = await send(`/api/research/${run.id}/connections`, 'PATCH', body);
    if (!sent.ok) throw new Error(sent.error);
    return sent.data.link as ResearchLink;
  }

  async function act(key: string, work: () => Promise<void>) {
    saving = key;
    failed = null;
    try {
      await work();
      await refresh();
      await load();
      // The graph was drawn with the old ties.
      void draw();
    } catch (err) {
      failed = { key, text: (err as Error).message };
    } finally {
      saving = '';
    }
  }

  const putAside = (key: string, title: string, find: () => Promise<string>) =>
    act(key, async () => {
      const id = await find();
      await patch({ action: 'dismiss', id });
      undo = { id, title };
    });

  const dismissThing = (id: string, title: string) => putAside(id, title, async () => id);
  /** A tie the other run noticed has no row here yet: make one, then put it aside. */
  const dismissRun = (r: RelatedRun) =>
    putAside(r.id, r.topic, async () => run.connections.find((c) => c.toKind === 'research' && c.toRef === r.id)?.id ?? (await patch({ action: 'add', toSessionId: r.id, reason: r.reason })).id);

  const restore = (id: string) =>
    act(id, async () => {
      await patch({ action: 'restore', id });
      if (undo?.id === id) undo = null;
    });

  let heading = $state<HTMLHeadingElement | null>(null);
  onMount(() => heading?.focus({ preventScroll: true }));
</script>

<div class="cx">
  <h2 id="connections-h" tabindex="-1" bind:this={heading}>Connections</h2>
  {#if !bare}<p class="intro">This research is in the middle. Press a name to see what it is tied to. Drag to look around.</p>{/if}

  <div class="pair" class:bare>
    {#if !bare}
    <div class="drawing">
      {#if graph}
        <ConnectionGraph {graph} {picked} busy={walk?.busy ?? null} added={walk?.added ?? []} onPick={pick} />
      {:else if problem}
        <div class="blank">
          <p role="alert">{problem}</p>
          <button type="button" class="btn" onclick={() => void draw()}>Try again</button>
        </div>
      {:else}
        <div class="blank"><p>Drawing the graph.</p></div>
      {/if}
      {#if graph}
        <ul class="key" aria-label="What the shapes mean">
          {#each Object.values(LINK_GROUP) as g (g.one)}<li><span class="dot" style:background={g.paint}></span>{g.one}</li>{/each}
          <li><span class="dot sq"></span>Page, research or other thing</li>
        </ul>
      {/if}
      {#if walk && graph && signature !== drawnFrom}
        <p class="note">There is more since this was drawn. <button type="button" class="link" onclick={() => void draw()}>Draw it again</button></p>
      {/if}
    </div>
    {/if}

    <section class="words" aria-labelledby="tied-h">
      <p class="live" aria-live="polite">{walk?.busy ? 'Looking.' : (walk?.told ?? '')}</p>
      {#if graph && problem}<p class="error" role="alert">{problem}</p>{/if}
      {#if away}<p class="note" role="status">The search over your other things is not answering just now. This shows what the research holds.</p>{/if}

      {#if walk?.picked.length}
        <ul class="chips" aria-label="Picked">
          {#each walk.picked as p (p.id)}<li><button type="button" class="btn sm" onclick={() => walk?.letGo(p.id)} aria-label="Let go of {p.name}">{p.name} ×</button></li>{/each}
        </ul>
      {/if}

      <h3 id="tied-h">{atRoot ? 'Tied to this research' : subject}</h3>
      {#if current && !atRoot}
        {#if current.name}<p class="note">{LINK_GROUP[current.name.group].one}{current.name.summary ? `. ${current.name.summary}` : ''}</p>{/if}
        <p class="acts">
          {#if source}<button type="button" class="btn sm" onclick={() => openSource(source.number)}>Read the page</button>{/if}
          {#if openHref}<a class="btn sm" href={openHref} data-sveltekit-reload target={isAway(openHref) ? '_blank' : undefined} rel={isAway(openHref) ? 'noopener' : undefined}>Open</a>{/if}
          {#if walk?.left(idOf(current))}<button type="button" class="btn sm" onclick={() => walk && current && void walk.more(idOf(current))}>Draw {walk.left(idOf(current))} more</button>{/if}
          {#if owner && !away && current.name}<a href={connectionsHref(elsewhere ? { about: elsewhere } : { q: current.name.name })} data-sveltekit-reload>Everything of yours about {current.name.name}</a>{/if}
          {#if walk?.start}<button type="button" class="link" onclick={() => walk?.start && pick(walk.start)}>Back to this research</button>{/if}
        </p>
        {#if mentions.length}
          <h4>Findings that name it</h4>
          <ul class="said">
            {#each mentions as f (f.id)}
              <li>{f.content}{#if f.number} <button type="button" class="link" onclick={() => openSource(f.number!)} aria-label="Source {f.number}">[{f.number}]</button>{/if}</li>
            {/each}
          </ul>
        {/if}
        <h4>Tied to it</h4>
      {:else if walk?.start && graph && walk.left(walk.start)}
        <p class="acts"><button type="button" class="btn sm" onclick={() => walk?.start && void walk.more(walk.start)}>Draw {walk.left(walk.start)} more</button></p>
      {/if}

      {#if ties.length}
        <ul class="ties">
          {#each ties.slice(0, listed) as t (t.id)}
            <li>
              <button type="button" class="link name" disabled={!!walk?.busy} onclick={() => show(t.id)}>{tieOf(t).label}</button>
              <span class="how">{t.group === 'thing' ? t.how : `${LINK_GROUP[t.group].one}, ${t.how}`}</span>
            </li>
          {/each}
        </ul>
        {#if ties.length > listed}<button type="button" class="btn sm" onclick={() => (listed += 20)}>Show {Math.min(20, ties.length - listed)} more</button>{/if}
      {:else if graph}
        {#if atRoot}
          <p>{run.live ? 'Nothing yet. Names, pages and other research show here as the search reads, with a graph of how they are tied.' : 'Nothing to draw. This research holds no names or pages that tie to anything.'}</p>
          <button type="button" class="btn sm" onclick={() => go('sources')}>See the pages it has read</button>
        {:else}
          <p class="note">Nothing else is tied to it.</p>
        {/if}
      {/if}
    </section>
  </div>

  <p class="live" aria-live="polite">
    {#if undo}Put aside “{undo.title}” <button type="button" class="link" disabled={!!saving} onclick={() => undo && void restore(undo.id)}>Undo</button>{/if}
  </p>
  {#if failed && failed.key === undo?.id}<p class="error" role="alert">{failed.text}</p>{/if}

  <section aria-labelledby="runs-h">
    <h3 id="runs-h">Other research</h3>
    {#if loadError}
      <p class="error" role="alert">{loadError} <button type="button" class="link" onclick={() => void load()}>Try again</button></p>
    {:else if runs === null}
      <p class="note">Looking.</p>
    {:else if !runs.length}
      <p class="note">None yet. Research that reads the same pages, or names the same uncommon things, will show here with the reason.</p>
    {:else}
      <ul class="cards">
        {#each runs as r (r.id)}
          <li>
            <a class="name" href={r.href}>{r.topic}</a>
            <p>{r.reason}</p>
            <button type="button" class="btn sm" disabled={!!saving} onclick={() => void dismissRun(r)}>{saving === r.id ? 'Saving' : 'Not connected'}<span class="sr-only">: {r.topic}</span></button>
            {#if failed?.key === r.id}<p class="error" role="alert">{failed.text}</p>{/if}
          </li>
        {/each}
      </ul>
    {/if}
  </section>

  {#if owner}
    <section aria-labelledby="site-h">
      <h3 id="site-h">Elsewhere on the site</h3>
      {#if !things.length}
        <p class="note">Nothing yet. Trips, posts, projects, saved stories and files that go with this research will show here.</p>
      {:else}
        <ul class="cards">
          {#each things as c (c.id)}
            <li>
              <span class="kind">{KIND[c.toKind] ?? 'Page'}</span>
              {#if c.href}
                <a class="name" href={c.href} data-sveltekit-reload target={isAway(c.href) ? '_blank' : undefined} rel={isAway(c.href) ? 'noopener' : undefined}>{c.title}</a>
              {:else}<span class="name">{c.title}</span>{/if}
              <p>{c.reason}</p>
              <button type="button" class="btn sm" disabled={!!saving} onclick={() => void dismissThing(c.id, c.title)}>{saving === c.id ? 'Saving' : 'Not connected'}<span class="sr-only">: {c.title}</span></button>
              {#if failed?.key === c.id}<p class="error" role="alert">{failed.text}</p>{/if}
            </li>
          {/each}
        </ul>
      {/if}
    </section>
  {/if}

  {#if dismissed.length}
    <details>
      <summary>Put aside ({dismissed.length})</summary>
      <ul class="ties">
        {#each dismissed as d (d.id)}
          <li>
            <span class="name">{d.title}</span>
            <button type="button" class="btn sm" disabled={!!saving} onclick={() => void restore(d.id)}>Bring back<span class="sr-only">: {d.title}</span></button>
            {#if failed?.key === d.id}<p class="error" role="alert">{failed.text}</p>{/if}
          </li>
        {/each}
      </ul>
    </details>
  {/if}
</div>

<style>
  .cx { container-type: inline-size; min-width: 0; }
  h2 { margin: 0; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-title-section); letter-spacing: var(--tracking-heading); line-height: var(--lh-title); }
  h2:focus { outline: none; }
  h3 { margin: 0 0 10px; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-num-md); letter-spacing: -0.04em; overflow-wrap: anywhere; }
  h4 { margin: 18px 0 6px; font-size: var(--fs-body-sm); }
  p { margin: 0 0 10px; font-size: var(--fs-body-sm); }
  .intro { margin-top: 8px; color: var(--text-secondary); }
  section { margin-top: 28px; min-width: 0; }
  ul { margin: 0; padding: 0; list-style: none; }

  .pair { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--tile-gap); --graph-height: clamp(440px, 72svh, 760px); }
  .drawing { min-width: 0; border: 1px solid var(--line-strong); border-radius: var(--radius-card); overflow: hidden; align-self: start; }
  .words { margin: 0; }
  .pair.bare { margin-top: 16px; }
  @container (min-width: 820px) {
    .pair:not(.bare) { grid-template-columns: minmax(0, 2.2fr) minmax(0, 1fr); }
    /* The list scrolls beside the drawing instead of making the page long under it. */
    .words { max-height: calc(var(--graph-height) + 60px); overflow-y: auto; padding-right: 4px; }
  }
  .blank { display: grid; place-content: center; justify-items: center; gap: 10px; height: var(--graph-height); padding: 16px; text-align: center; }
  .key { display: flex; flex-wrap: wrap; gap: 6px 16px; padding: 10px 12px; border-top: 1px solid var(--line-strong); font-size: var(--fs-label); color: var(--text-secondary); }
  .key li { display: flex; align-items: center; gap: 6px; }
  .dot { width: 12px; height: 12px; border-radius: 50%; border: 1px solid var(--text-primary); flex: none; }
  .dot.sq { border-radius: 0; background: var(--c-burnt); }
  .drawing .note { padding: 0 12px; }

  .live { margin: 0; }
  .live:not(:empty) { margin-bottom: 8px; }
  .note, .how, .kind { color: var(--text-secondary); }
  .how, .kind { font-size: var(--fs-label); }
  .error { color: var(--error); }
  .chips, .acts { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-bottom: 12px; }
  .said li { padding: 6px 0; font-size: var(--fs-body-sm); border-top: 1px solid var(--line-hair); }
  .ties li { display: flex; flex-direction: column; align-items: flex-start; padding: 6px 0; border-bottom: 1px solid var(--line-hair); }
  .ties { margin-bottom: 10px; }
  .cards { display: grid; gap: var(--tile-gap); grid-template-columns: repeat(auto-fill, minmax(min(100%, 280px), 1fr)); }
  .cards li { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; padding: 16px; border: 1px solid var(--line-strong); border-radius: var(--radius-card); min-width: 0; }
  .cards p { margin: 0; overflow-wrap: anywhere; }
  .cards .btn { margin-top: auto; }
  .name { font-weight: 700; color: var(--text-primary); font-size: var(--fs-body-sm); overflow-wrap: anywhere; }
  a.name, .acts a:not(.btn) { display: inline-flex; align-items: center; min-height: 44px; color: var(--text-primary); text-decoration: underline; text-underline-offset: 3px; }
  .link { min-height: 44px; min-width: 44px; padding: 0; border: 0; background: none; color: var(--text-primary); font: inherit; text-align: left; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  .link:disabled { cursor: default; opacity: 0.6; }
  .said .link { min-height: 0; }
  .btn { min-height: 44px; }
  .link:focus-visible, a:focus-visible, summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  details { margin-top: 24px; }
  summary { min-height: 44px; display: flex; align-items: center; gap: 8px; cursor: pointer; font-size: var(--fs-body-sm); }
  summary::before { content: '+'; }
  details[open] summary::before { content: '−'; }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
