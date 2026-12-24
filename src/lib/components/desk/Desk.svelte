<svelte:options css="injected" />

<script lang="ts">
  // The owner's desk: the first thing on the home page when he is signed in.
  // A sentence, then what needs him, what daydream noticed and what ran, then
  // the six places he goes most. The visitor's page starts below it.
  //
  // Its own chunk, loaded by +page.ts only when the server sent a desk, with
  // its styles inside (extracted styles would be linked
  // on every visitor's page).
  //
  // The landing page is paper whatever the theme, so the desk takes the
  // reader's theme for itself.
  import { useSiteTheme } from '$lib/theme/site-theme.svelte';
  import { deskCookie, type DeskData } from '$lib/today/desk';
  import { NEEDS_HREF } from '$lib/today/needs-state';
  import DeskNotes from './DeskNotes.svelte';

  let { first, late, folded: foldedAtLoad }: { first: DeskData | null; late: Promise<DeskData | null> | null; folded: boolean } = $props();

  const theme = useSiteTheme();
  // svelte-ignore state_referenced_locally
  let folded = $state(foldedAtLoad);
  let allNeeds = $state(false);
  const NEEDS_SHOWN = 3;

  function fold(next: boolean) {
    folded = next;
    document.cookie = deskCookie(next, location.protocol === 'https:');
  }
  /** Another app answers there, so the browser has to load it. */
  const elsewhere = (href: string) => (/^\/(jkai(?!\/daydreams)|drive)\b/.test(href) ? '' : undefined);
</script>

<section class="desk" class:sr-dark={theme?.value !== 'day'} class:folded aria-label="Your desk">
  <div class="in">
    {#if first}
      {@render laid(first)}
    {:else if late}
      {#await late}
        <div class="top"><h2>Your desk</h2></div>
        {#if !folded}<div class="wait" role="status">Reading what happened today…</div>{/if}
      {:then d}
        {#if d}{@render laid(d)}{:else}<div class="top"><h2>Your desk could not be read just now.</h2></div>{/if}
      {/await}
    {/if}
  </div>
</section>

{#snippet laid(d: DeskData)}
  <div class="top">
    <h2>{d.title}</h2>
    <p class="date">{d.date}</p>
    <button type="button" class="fold" aria-expanded={!folded} aria-controls="desk-body" onclick={() => fold(!folded)}>
      {folded ? 'Open the desk' : 'Fold away'}
    </button>
  </div>

  <div id="desk-body" hidden={folded}>
    {#if d.briefing}
      <a class="brief" href={d.briefing.href}><span class="brief-k">Briefing</span><span class="brief-t">{d.briefing.headline}</span></a>
    {/if}

    <div class="cols">
      <section aria-labelledby="desk-needs">
        <h3 id="desk-needs" class:hot={!!d.needs?.length}>Needs you</h3>
        {#if d.needs === null}
          <p class="quiet">This part could not be read just now.</p>
        {:else if !d.needs.length}
          <p class="quiet">Nothing is waiting for you and nothing is broken.</p>
        {:else}
          <ul>
            {#each allNeeds ? d.needs : d.needs.slice(0, NEEDS_SHOWN) as n (n.key)}
              <li>
                <a class="need" href={n.href} data-sveltekit-reload={elsewhere(n.href)}>
                  <span class="t">{n.title}</span>
                  <span class="s" class:fault={n.tone === 'fault'}>{n.why}</span>
                </a>
              </li>
            {/each}
          </ul>
          <a class="foot" href={NEEDS_HREF} data-sveltekit-reload>All of it, in one list</a>
          {#if d.needs.length > NEEDS_SHOWN}
            <button type="button" class="foot" aria-expanded={allNeeds} onclick={() => (allNeeds = !allNeeds)}>
              {allNeeds ? 'Show fewer' : `Show ${d.needs.length - NEEDS_SHOWN} more`}
            </button>
          {/if}
        {/if}
      </section>

      <DeskNotes notes={d.notes} unanswered={d.unanswered} outcomes={d.outcomes} />

      <section aria-labelledby="desk-ran">
        <h3 id="desk-ran">Ran today</h3>
        {#if d.ran}
          <p class="ran">{d.ran.sentence}</p>
          <ul class="runs">
            {#each d.ran.rows as r (r.key)}
              <li><a href={r.href} data-sveltekit-reload={elsewhere(r.href)}>{r.title}</a> <span>{r.how}</span></li>
            {/each}
            {#if d.ran.next}
              <li><a href={d.ran.next.href} data-sveltekit-reload="">{d.ran.next.title}</a> <span>Next, {d.ran.next.when}</span></li>
            {/if}
          </ul>
          <a class="foot" href="/jkai/canvas" data-sveltekit-reload>All workflows</a>
        {:else}
          <p class="quiet">This part could not be read just now.</p>
        {/if}
      </section>
    </div>

    {#if d.places.length}
      <nav class="places sr-grid" data-kind="cols" aria-label="Where you go most">
        {#each d.places as p (p.href)}
          <a href={p.href} data-sveltekit-reload={p.external ? '' : undefined}><span class="t">{p.label}</span><span class="c">{p.context}</span></a>
        {/each}
      </nav>
    {/if}
  </div>
{/snippet}

<style>
  .desk {
    background: var(--bg);
    color: var(--text-primary);
    border-bottom: 1px solid var(--line-strong);
    font-family: var(--font-body);
    font-size: var(--fs-label);
    line-height: 1.45;
  }
  .in {
    max-width: 1312px;
    margin: 0 auto;
    padding: 14px clamp(16px, 4vw, 64px) 12px;
  }
  .folded .in {
    padding-block: 10px;
  }
  .top {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 2px 20px;
  }
  h2 {
    flex: 1 1 auto;
    margin: 0;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: clamp(1.25rem, 1.9vw, 1.625rem);
    line-height: 1.2;
    letter-spacing: var(--tracking-display);
  }
  .folded h2 {
    font-size: var(--fs-body);
    letter-spacing: 0;
  }
  .date {
    margin: 0;
    color: var(--text-secondary);
  }
  button {
    margin: 0;
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    color: var(--text-secondary);
    cursor: pointer;
  }
  a {
    color: inherit;
    text-decoration: none;
  }
  .fold,
  .foot {
    min-height: 28px;
    text-decoration: underline;
    text-decoration-color: var(--line-strong);
    text-underline-offset: 4px;
  }
  .foot {
    display: inline-flex;
    align-items: center;
    color: var(--text-secondary);
  }
  :is(.fold, .foot):hover,
  .runs a:hover,
  .need:hover .t {
    color: var(--accent-text);
  }
  :is(a, button):focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .wait {
    min-height: 282px;
    padding-top: 12px;
    color: var(--text-muted);
  }

  .brief {
    display: flex;
    gap: 10px;
    margin-top: 4px;
    color: var(--text-secondary);
  }
  .brief-k {
    flex: none;
    font-weight: 600;
    color: var(--text-primary);
  }
  .brief-t {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .brief:hover .brief-t {
    color: var(--accent-text);
  }

  .cols {
    display: flex;
    margin-top: 10px;
    border-top: 1px solid var(--line);
  }
  /* DeskNotes draws the middle column and wears the same two rules. */
  .cols > :global(section) {
    flex: 1.1 1 0;
    min-width: 0;
    padding: 10px 24px 6px;
    border-left: 1px solid var(--line);
  }
  .cols > :global(section:nth-child(2)) {
    flex-grow: 1.5;
  }
  .cols > :global(section:first-child) {
    padding-left: 0;
    border-left: 0;
  }
  .cols > :global(section:last-child) {
    flex-grow: 0.95;
    padding-right: 0;
  }
  .cols :global(h3) {
    margin: 0 0 6px;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    font-weight: 500;
    letter-spacing: var(--tracking-label);
    text-transform: uppercase;
    color: var(--text-secondary);
  }
  .cols :global(h3.hot) {
    color: var(--accent-text);
  }
  .cols :global(.quiet) {
    margin: 0;
    color: var(--text-secondary);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .need {
    display: block;
    padding: 4px 0;
  }
  .need .t {
    display: block;
    font-size: var(--fs-body-sm);
    font-weight: 600;
    line-height: 1.3;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .need .s {
    display: -webkit-box;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    -webkit-box-orient: vertical;
    overflow: hidden;
    color: var(--text-secondary);
    overflow-wrap: anywhere;
  }
  .need .s.fault {
    color: var(--error);
  }
  .ran {
    margin: 0 0 4px;
    font-size: var(--fs-body-sm);
    font-weight: 600;
  }
  .runs li {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    padding: 3px 0;
  }
  .runs a {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .runs span {
    flex: none;
    color: var(--text-secondary);
  }

  .places {
    --cols: 6;
    --cols-phone: 2;
    gap: 8px;
    padding-top: 10px;
    border-top: 1px solid var(--line);
  }
  .places a {
    display: flex;
    align-items: baseline;
    gap: 8px;
    min-width: 0;
    padding: 7px 12px;
    background: var(--surface-card);
    border: 1px solid var(--line);
    transition: border-color var(--t-border) var(--ease-out);
  }
  .places a:hover {
    border-color: var(--accent);
  }
  .places .t {
    min-width: 0;
    font-weight: 600;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .places .c {
    flex: 0 100 auto;
    min-width: 0;
    margin-left: auto;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--fs-label-xs);
    color: var(--text-muted);
  }

  @media (max-width: 960px) {
    .cols {
      flex-direction: column;
    }
    .cols > :global(section) {
      flex: none;
      padding: 12px 0;
      border-left: 0;
    }
    .cols > :global(section + section) {
      border-top: 1px solid var(--line);
    }
    .places {
      --cols: 2;
    }
    .places a {
      min-height: 44px;
      align-items: center;
    }
    .fold,
    .foot {
      min-height: 44px;
    }
    .date {
      flex: 1 1 auto;
    }
    h2 {
      flex-basis: 100%;
    }
    .wait {
      min-height: 420px;
    }
  }
  @media (max-width: 480px) {
    /* The name is what he looks for; the room it is in only crowds it out. */
    .places .c {
      display: none;
    }
  }
  @media print {
    .desk {
      display: none;
    }
  }
</style>
