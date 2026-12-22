<script lang="ts">
  // The daydream hub's chrome, worn by every room.
  //
  // Five rooms, five routes. This layout is the cover, the rail and the
  // foot; a room is whatever renders between them. The cover is small and says
  // which room this is: the notes are what the page is for, so nothing that
  // describes them stands between him and the first one. The rail is a row of
  // real links, so a tab is a navigation and never a `?tab=` state change — the
  // same-route trap that killed five shipped links lives in git history now.
  //
  // The rooms render inside `DsVocab`, which carries the shared CSS vocabulary
  // (band, card, pill, tag, table, button) — /home's pages wear it too.
  import type { Snippet } from 'svelte';
  import { invalidateAll } from '$app/navigation';
  import { page } from '$app/state';
  import DaydreamShell from '$lib/components/jkai/daydream/hub/DaydreamShell.svelte';
  import DsVocab from '$lib/components/jkai/daydream/hub/DsVocab.svelte';
  import LoadErrorCard from '$lib/components/jkai/daydream/hub/LoadErrorCard.svelte';
  import { feedSentence, HUB_BASE, hubTabs, isRoom, ROOM_HEAD } from '$lib/daydream/hub';
  import { postThought } from '$lib/daydream/feed-client';
  import type { LayoutData } from './$types';

  let { data, children }: { data: LayoutData; children: Snippet } = $props();

  const counts = $derived(data.counts);
  // A member holding jkai · daydreams reaches What came of it only: the rest
  // of the rail and the on/off are the owner's.
  const member = $derived(data.member === true);
  const active = $derived.by(() => {
    const seg = page.url.pathname.slice(HUB_BASE.length + 1).split('/')[0];
    return isRoom(seg) ? seg : 'feed';
  });

  let togglingEnabled = $state(false);
  async function toggleEnabled() {
    togglingEnabled = true;
    const r = await postThought({ action: 'set_enabled', enabled: !data.enabled });
    if (!r.ok) console.error('[daydream] toggle failed:', r.error);
    else await invalidateAll();
    togglingEnabled = false;
  }

  const tabs = $derived(hubTabs({ ...counts, checksWaiting: counts.checks.waiting }));
  const head = $derived(ROOM_HEAD[active]);
  const line = $derived(active === 'feed' ? (data.hubError ? '' : feedSentence(counts)) : member ? 'Whether daydream is worth having, in figures.' : head.line);
</script>

<svelte:head><title>{head.title} · Daydreams</title></svelte:head>

<DaydreamShell
  path="/jkai/daydreams"
  kicker="jkai · Daydreams"
  title={[head.title]}
  compactCover
  standfirst={line}
  live={data.enabled}
  liveBusy={togglingEnabled}
  ontoggleLive={member ? undefined : toggleEnabled}
  tabs={member ? tabs.filter((t) => t.id === 'impact') : tabs}
  {active}
  footer={['strangeramblings.com/jkai/daydreams', member ? 'Figures only' : 'Only you can see this']}
>
  <DsVocab>
    {#if data.hubError}
      <section class="band">
        <div class="inner">
          <LoadErrorCard kicker="The counts did not load" message={data.hubError} note="The numbers on the tabs are blank until they do. The page below reads its own data." />
        </div>
      </section>
    {/if}

    {#if !data.enabled}
      <section class="band">
        <div class="inner">
          <div class="card t-watch">
            <p class="card-kicker">Paused</p>
            <p class="card-body">
              jkai is not looking at anything new. Press Paused at the top to start it again. Your notes are still here.
            </p>
          </div>
        </div>
      </section>
    {/if}

    {@render children()}
  </DsVocab>
</DaydreamShell>

