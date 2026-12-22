<svelte:head><title>Admin — Strange Ramblings</title></svelte:head>
<script lang="ts">
  // The way in to everything the owner runs: what is waiting, what he opens
  // most, the three engines, then every page. The first three are stored
  // readings the server already has, so nothing at the top arrives late.
  import { page } from '$app/state';
  import PageWrap from '$lib/components/admin/PageWrap.svelte';
  import PageHeader from '$lib/components/admin/PageHeader.svelte';
  import HostStatusStrip from '$lib/components/admin/HostStatusStrip.svelte';
  import DependencyStatusPanel from '$lib/components/admin/DependencyStatusPanel.svelte';
  import EnginesBand from '$lib/components/admin/EnginesBand.svelte';
  import EveryPage from '$lib/components/admin/EveryPage.svelte';
  import { reachableSections } from '$lib/components/admin/admin-nav';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  const o = $derived(data.overview);
  const sections = $derived(reachableSections(page.data.isOwner ? null : ((page.data.navReach as string[] | undefined) ?? [])));
</script>

<PageWrap width="wide">
  {#snippet head()}
    <PageHeader
      kicker="Strange Ramblings"
      title="Admin"
      sub={o ? 'What needs you, what you use most, and every control on the site.' : 'The controls you can look round.'}
    />
  {/snippet}

  <div class="overview">
    {#if o}
      <div class="first" class:sr-grid={o.used.length > 0} data-kind="split">
        <section aria-labelledby="needs-h">
          <h2 id="needs-h">Needs you</h2>
          {#if o.needs.rows.length}
            <ul class="needs">
              {#each o.needs.rows as r (r.id)}
                <li>
                  <a href={r.href} data-tone={r.tone}>
                    <span class="what">
                      <span class="line">{r.text}</span>
                      {#if r.detail}<span class="more">{r.detail}</span>{/if}
                    </span>
                    <span class="go" aria-hidden="true">→</span>
                  </a>
                </li>
              {/each}
            </ul>
          {:else}
            <p class="clear"><strong>Nothing needs you.</strong> Looked at {o.needs.checked.slice(0, -1).join(', ')} and {o.needs.checked.at(-1)}.</p>
          {/if}
        </section>
        {#if o.used.length}
          <section aria-labelledby="used-h">
            <h2 id="used-h">Most used</h2>
            <ul class="used sr-grid" data-kind="cols">
              {#each o.used as p (p.href)}
                <li><a href={p.href}><span class="line">{p.label}</span><span class="more">{p.section}</span></a></li>
              {/each}
            </ul>
          </section>
        {/if}
      </div>

      <section aria-labelledby="engines-h">
        <div class="beside">
          <h2 id="engines-h">Engines</h2>
          {#if o.engines.calls}
            <a class="spend" href="/admin/ops/costs">
              {o.engines.calls.toLocaleString('en-GB')} model {o.engines.calls === 1 ? 'call' : 'calls'} today{o.engines.money ? `, ${o.engines.money}` : ''}
            </a>
          {/if}
        </div>
        <EnginesBand chat={o.engines.chat} workflows={o.engines.workflows} daydreams={o.engines.daydreams} />
      </section>
    {/if}

    <div><EveryPage {sections} notes={o?.notes} attention={o?.attention} /></div>

    <!-- Owner only: the strip carries tailnet addresses, and the panel's GET can
         start a network check. Last, because both ask the network and take their
         time; anything red here is already a line under "Needs you". -->
    {#if o}
      <section id="machines" aria-labelledby="machines-h">
        <h2 id="machines-h">Machines and services</h2>
        <HostStatusStrip />
        <DependencyStatusPanel />
      </section>
    {/if}
  </div>
</PageWrap>

<style>
  #machines {
    scroll-margin-top: calc(var(--site-nav-height, 48px) + 16px);
  }
  .overview {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: clamp(28px, 3vw, 40px);
  }
  h2 {
    margin: 0 0 12px;
    font-family: var(--font-display);
    font-size: var(--fs-display-xs);
    font-weight: var(--font-display-weight);
    letter-spacing: var(--tracking-display);
  }
  .first {
    align-items: start;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
    border-top: 1px solid var(--line-strong);
  }
  li {
    border-bottom: 1px solid var(--line-hair);
  }
  li a {
    display: flex;
    align-items: center;
    gap: 14px;
    min-height: 44px;
    padding: 9px 12px;
    color: var(--text-primary);
    text-decoration: none;
  }
  li a:hover {
    background: var(--accent-tint-08);
  }
  li a:focus-visible,
  .spend:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  .line {
    font-weight: 600;
  }
  .more {
    font-size: var(--fs-label);
    line-height: 1.45;
    color: var(--text-secondary);
  }

  /* Colour is how much it matters, and the order already says the same. */
  .needs a {
    border-left: 3px solid var(--line-strong);
  }
  .needs a[data-tone='urgent'] {
    border-left-color: var(--error);
  }
  .needs a[data-tone='action'] {
    border-left-color: var(--accent);
  }
  .what {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .go {
    color: var(--accent-text);
  }
  .clear {
    margin: 0;
    padding: 14px 0;
    border-block: 1px solid var(--line-strong);
    color: var(--text-secondary);
  }
  .clear strong {
    color: var(--text-primary);
  }
  /* Two across on a phone, so the engines are not pushed off the second screen. */
  .used {
    --cols: 1;
    --cols-phone: 2;
    gap: 0 12px;
  }
  .used a {
    justify-content: space-between;
  }

  .beside {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: space-between;
    gap: 0 24px;
  }
  .spend {
    margin-bottom: 12px;
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
    text-decoration: underline;
    text-decoration-color: var(--line-strong);
    text-underline-offset: 4px;
  }
  .spend:hover {
    color: var(--accent-text);
  }

  @media (max-width: 900px) {
    .first {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  @media (max-width: 760px) {
    .used a {
      flex-direction: column;
      align-items: flex-start;
      justify-content: center;
      gap: 0;
      height: 100%;
    }
  }
</style>
