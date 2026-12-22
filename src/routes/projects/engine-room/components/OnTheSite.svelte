<script lang="ts">
  // OnTheSite — the routes on the real site that this page accounts for, from the route
  // ledger joined to the deployed build's manifest (facts.server.ts). A route the build stops
  // serving drops off this list on the next deploy; one the ledger hasn't placed fails the
  // drift test before it gets that far. Paths are shown, never linked: none of them are public.
  //
  // Set as a ledger: the path and its methods, the plain sentence, and who may use it.
  import { WHO_LABEL, type Who } from '../lib/routes';

  interface RouteFact { path: string; kind: 'api' | 'page'; methods: string[]; who: Who; what: string }
  let { routes, title = 'Where this lives on the real site', compact = false }: { routes: RouteFact[]; title?: string; compact?: boolean } = $props();
  const FOLD = 8;
  let all = $state(false);
  const visible = $derived(all ? routes : routes.slice(0, FOLD));
</script>

{#if routes.length}
  <section class:compact aria-label={title}>
    <header class="ots-head">
      <h2 class="title">{title}</h2>
      {#if !compact}<p class="say">Every page and endpoint this chapter accounts for, as the deployed site serves them. There are {routes.length}. None are public, so none are links.</p>{/if}
    </header>
    <ul class="ots-list">
      {#each visible as r (r.path)}
        <li>
          <span class="ots-sig"><code>{r.path}</code><span>{r.kind === 'api' && r.methods.length ? r.methods.join(', ') : 'Page'}</span></span>
          <span class="ots-what">{r.what}</span>
          <span class="ots-who">{WHO_LABEL[r.who]}</span>
        </li>
      {/each}
    </ul>
    {#if routes.length > FOLD}<button class="er-btn quiet ots-more" onclick={() => (all = !all)} aria-expanded={all}>{all ? 'Show fewer' : `Show all ${routes.length}`}</button>{/if}
  </section>
{/if}

<style>
  .ots-head { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 16px clamp(28px, 4cqi, 64px); margin-bottom: 28px; }
  .ots-head .title { --title: clamp(1.75rem, 3.6cqi, 3.5rem); flex: 1.2 1 380px; }
  .ots-head .say { flex: 1 1 320px; }
  .ots-list { list-style: none; margin: 0; padding: 0; border-bottom: 2px solid var(--p-line); }
  .ots-list li { display: flex; flex-wrap: wrap; gap: 6px 32px; padding: 14px 0; border-top: 2px solid var(--p-line); }
  .ots-sig { flex: 1.3 1 300px; min-width: 0; display: grid; gap: 4px; align-content: start; }
  .ots-sig code { font-family: var(--font-mono); font-size: var(--fs-body-sm); overflow-wrap: anywhere; }
  .ots-sig span { font-family: var(--font-mono); font-size: var(--fs-label); color: var(--p-soft); }
  .compact .ots-sig { flex-basis: 100%; }
  .ots-what { flex: 1.8 1 300px; min-width: 0; font-size: var(--fs-body); line-height: 1.45; }
  .ots-who { flex: 0 1 170px; font-size: var(--fs-body-sm); line-height: 1.4; color: var(--p-soft); }
  .ots-more { margin-top: 24px; }
</style>
