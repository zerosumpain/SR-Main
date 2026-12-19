<script lang="ts">
  import type { PageData, ActionData } from './$types';
  import { enhance } from '$app/forms';
  import PageWrap from '$lib/components/admin/PageWrap.svelte';
  import PageHeader from '$lib/components/admin/PageHeader.svelte';
  import GroupEditor from './GroupEditor.svelte';
  import ContactCard from './ContactCard.svelte';
  import { groupStatus } from '$lib/components/whatsapp-contacts/group-guide';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  type Tab = 'groups' | 'people' | 'seen' | 'how';
  let tab = $state<Tab>('groups');
  let picked = $state<string | null>(null);
  let dirty = $state(false);
  let addOpen = $state(false);

  const listed = $derived(data.contacts.filter((c) => c.tier !== 'unlisted'));
  const seen = $derived(data.contacts.filter((c) => c.tier === 'unlisted'));
  // Active groups first, then the most recently heard from.
  const groups = $derived(
    [...data.groups].sort((a, b) => Number(b.enabled) - Number(a.enabled) || (b.lastSeenAt ?? '').localeCompare(a.lastSeenAt ?? '')),
  );
  const selected = $derived(groups.find((g) => g.jid === picked) ?? groups[0]);
  const activeCount = $derived(data.groups.filter((g) => g.enabled).length);
  const plans = $derived(data.groups.reduce((n, g) => n + g.agreements.filter((a) => a.status === 'open' || a.status === 'settled').length, 0));

  function pick(jid: string) {
    if (jid === selected?.jid) return;
    if (dirty && !confirm('You have unsaved changes to this group. Leave them?')) return;
    dirty = false;
    picked = jid;
  }
  function go(t: Tab) {
    if (t !== 'groups' && tab === 'groups' && dirty && !confirm('You have unsaved changes to this group. Leave them?')) return;
    if (t !== 'groups') dirty = false;
    tab = t;
  }
  function ago(iso: string | null): string {
    if (!iso) return 'no messages yet';
    const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
    if (mins < 60) return `${Math.max(1, mins)}m ago`;
    if (mins < 60 * 24) return `${Math.round(mins / 60)}h ago`;
    return `${Math.round(mins / 1440)}d ago`;
  }

  const keep = () => async ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) => {
    await update({ reset: false });
  };
</script>

<svelte:head><title>WhatsApp contacts · Connections</title></svelte:head>

<svelte:window
  onbeforeunload={(e) => {
    if (dirty) e.preventDefault();
  }}
/>

<PageWrap>
  {#snippet head()}
    <PageHeader
      kicker="Connections · WhatsApp"
      title="Groups and people"
      sub="Set how jkai joins in each group chat, and who it answers. Groups run on their own, entirely apart from your jkai."
      summary={[
        { label: 'Groups active', value: String(activeCount), sub: `of ${data.groups.length}`, tone: activeCount ? 'lit' : null },
        { label: 'People', value: String(listed.length), sub: `${listed.filter((c) => c.tier === 'trusted').length} trusted` },
        { label: 'Seen in groups', value: String(seen.length), sub: seen.length ? 'to sort out' : 'all sorted' },
        { label: 'Plans on the go', value: String(plans), sub: 'across groups' },
      ]}
    />
  {/snippet}

  {#if form && 'error' in form && form.error}
    <p class="banner err" role="alert">{form.error}</p>
  {/if}

  <div class="nm-tabs" role="tablist">
    <button type="button" class="nm-tab" class:active={tab === 'groups'} role="tab" aria-selected={tab === 'groups'} onclick={() => go('groups')}>Groups <span class="nm-tab-count">{data.groups.length}</span></button>
    <button type="button" class="nm-tab" class:active={tab === 'people'} role="tab" aria-selected={tab === 'people'} onclick={() => go('people')}>People <span class="nm-tab-count">{listed.length}</span></button>
    <button type="button" class="nm-tab" class:active={tab === 'seen'} role="tab" aria-selected={tab === 'seen'} onclick={() => go('seen')}>Seen in groups <span class="nm-tab-count">{seen.length}</span></button>
    <button type="button" class="nm-tab" class:active={tab === 'how'} role="tab" aria-selected={tab === 'how'} onclick={() => go('how')}>How it works</button>
  </div>

  {#if tab === 'groups'}
    {#if !groups.length}
      <div class="empty">
        <h2>No groups yet</h2>
        <ol>
          <li>Add jkai's WhatsApp number to a group, like any other contact.</li>
          <li>Wait for anyone to send a message there. The group appears here, switched off.</li>
          <li>Open it, pick a style, switch it on and save.</li>
        </ol>
      </div>
    {:else}
      <div class="split sr-grid" data-kind="split" data-ratio="rail" style="--split-aside: 16rem">
        <nav class="glist" aria-label="Groups">
          {#each groups as g (g.jid)}
            {@const st = groupStatus({ enabled: g.enabled, engagement: g.engagement, readOnly: g.readOnly, mutedUntil: g.engine.mutedUntil, unpromptedPaused: g.engine.unpromptedPaused })}
            {@const failing = g.safety.filter((c) => c.ok === false).length}
            <button type="button" class="gitem" class:on={g.jid === selected?.jid} aria-current={g.jid === selected?.jid} onclick={() => pick(g.jid)}>
              <span class="gname">{g.name || 'Unnamed group'}</span>
              <span class="gmeta">
                <span class="status s-{st.tone}"><span class="led"></span>{st.label}</span>
                <span>{ago(g.lastSeenAt)}</span>
              </span>
              {#if failing || g.readOnly || g.memories.length || g.agreements.length}
                <span class="gfacts">
                  {#if failing}<span class="gbad">{failing} safety check{failing === 1 ? '' : 's'} failing</span>{/if}
                  {#if g.readOnly}<span>read-only</span>{/if}
                  {#if g.memories.length}<span>{g.memories.length} notes</span>{/if}
                  {#if g.agreements.length}<span>{g.agreements.length} plans</span>{/if}
                </span>
              {/if}
            </button>
          {/each}
          <p class="hint">New groups appear here, switched off, the first time anyone writes in one jkai has been added to.</p>
        </nav>

        <div class="detail">
          {#if selected}
            {#key selected.jid}
              <GroupEditor
                group={selected}
                features={data.engineFeatures}
                defaultPrompt={data.engineDefaultPrompt}
                noteKinds={data.noteKinds}
                agreementStatuses={data.agreementStatuses}
                needs={data.needs}
                guardReasons={data.guardReasons}
                bind:dirty
              />
            {/key}
          {/if}
        </div>
      </div>
    {/if}
  {/if}

  {#if tab === 'people'}
    <section class="stack">
      <p class="lead">People jkai answers in its direct messages, and what it may do for them. You always get full jkai in your own chat. Nobody else ever gets your email, memory, notes, files, location history or the house.</p>
      <div class="addbox" class:open={addOpen}>
        {#if !addOpen}
          <button type="button" class="nm-save-btn" onclick={() => (addOpen = true)}>Add a person</button>
        {:else}
          <form method="POST" action="?/saveContact" use:enhance={() => async ({ result, update }) => { await update({ reset: true }); if (result.type === 'success') addOpen = false; }} class="addform sr-grid" data-kind="tiles" style="--layout-tile-min: 13rem">
            <input type="hidden" name="prevTier" value="" />
            <input type="hidden" name="neverShare" value="" />
            <label class="field">
              <span class="sr-label-tight">Number with country code</span>
              <input class="nm-text-input" name="number" placeholder="447700900123" inputmode="tel" required />
            </label>
            <label class="field">
              <span class="sr-label-tight">Name jkai uses</span>
              <input class="nm-text-input" name="alias" maxlength="60" />
            </label>
            <label class="field">
              <span class="sr-label-tight">Access</span>
              <select class="nm-text-input" name="tier">
                <option value="guest">Guest: web, news and charts</option>
                <option value="trusted">Trusted: what you tick</option>
                <option value="blocked">Blocked</option>
              </select>
            </label>
            <div class="addacts">
              <button class="nm-save-btn" type="submit">Add</button>
              <button type="button" class="row-link" onclick={() => (addOpen = false)}>Cancel</button>
            </div>
          </form>
        {/if}
      </div>
      {#each listed as c (c.number)}
        <ContactCard {c} capabilities={data.capabilities} />
      {:else}
        <p class="empty-line">Nobody yet. Add someone above, or sort out people seen in your groups.</p>
      {/each}
    </section>
  {/if}

  {#if tab === 'seen'}
    <section class="stack">
      <p class="lead">People who wrote in a group jkai is in but who you haven't sorted yet. In groups that are on, jkai answers them as guests; it ignores their direct messages. Make them a guest, trust them, or block them.</p>
      {#each seen as c (c.number)}
        <ContactCard {c} capabilities={data.capabilities} />
      {:else}
        <p class="empty-line">Everyone is sorted.</p>
      {/each}
    </section>
  {/if}

  {#if tab === 'how'}
    <section class="how sr-grid" data-kind="tiles" style="--layout-tile-min: 18rem">
      <div class="how-card">
        <h3>Groups are walled off</h3>
        <p>A group runs on its own engine, entirely apart from your jkai: no calendar, email, files, memory, graph, tools or MCP, on a hosted model that can never run on your servers. It can search the public web if you leave that on, and nothing else.</p>
      </div>
      <div class="how-card">
        <h3>Each group remembers alone</h3>
        <p>Its prompt, tone, notes, plans and diary stay with that group and are used nowhere else. Forgetting a group deletes all of it.</p>
      </div>
      <div class="how-card">
        <h3>Speaking first, sparingly</h3>
        <p>Reminders of plans the group made, and the occasional conversation starter, recap or awards post, within the weekly limit and quiet hours you set. It backs off when ignored and never adds anything to a calendar.</p>
      </div>
      <div class="how-card">
        <h3>Checked before it is sent</h3>
        <p>Every reply, poll and search query passes a guard first. Contact details nobody in the group wrote, terms you block, your instructions recited back, keys and internal addresses are refused. Each group's Safety tab shows the checks, live, and everything that was stopped.</p>
      </div>
      <div class="how-card">
        <h3>The chat leads, memory follows</h3>
        <p>A reply reads the recent chat first. Notes and diary entries come in only when they fit what is being talked about now or who is talking, as much as each group's memory weight allows.</p>
      </div>
      <div class="how-card">
        <h3>The group stays in charge</h3>
        <p>“jkai quiet” mutes it for a day; “jkai stop nudging” pauses unprompted messages. Commands can only make it quieter than you set here.</p>
      </div>
      <div class="how-card wide">
        <h3>Direct messages</h3>
        <p>People's DMs run on jkai with only the capabilities ticked on their card. Never offered to anyone else, whatever is ticked: your email, memory, notes, files, location history, and controlling the house.</p>
        <dl class="caps sr-grid" data-kind="tiles" style="--layout-tile-min: 16rem">
          {#each data.capabilities as cap (cap.id)}
            <div><dt>{cap.label}{#if cap.minLevel === 'trusted'} <span class="tag">Trusted</span>{/if}</dt><dd>{cap.description}</dd></div>
          {/each}
        </dl>
      </div>
    </section>
  {/if}
</PageWrap>

<style>
  .banner { margin: 0 0 1rem; padding: 0.6rem 0.8rem; border: 1px solid var(--error); color: var(--error); font-size: var(--fs-body-sm); }

  .split { display: grid; gap: 1.5rem; align-items: start; }
  .glist { display: flex; flex-direction: column; gap: 0.4rem; position: sticky; top: calc(var(--site-nav-height, 3rem) + 0.75rem); }
  .gitem { display: flex; flex-direction: column; gap: 0.3rem; text-align: left; background: none; border: 1px solid var(--line-hair); padding: 0.65rem 0.75rem; font: inherit; color: inherit; cursor: pointer; }
  .gitem:hover { border-color: var(--line-strong); }
  .gitem.on { border-color: var(--text-primary); border-left: 3px solid var(--accent); background: var(--accent-tint-08); }
  .gname { font-weight: 600; font-size: var(--fs-body-sm); }
  .gmeta { display: flex; justify-content: space-between; gap: 0.5rem; font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-muted); }
  .gbad { color: var(--error); }
  .gfacts { display: flex; flex-wrap: wrap; gap: 0.6rem; font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-ghost); }
  .status { display: inline-flex; align-items: center; gap: 0.35rem; text-transform: uppercase; letter-spacing: 0.08em; }
  .led { width: 7px; height: 7px; border-radius: 100px; background: var(--text-ghost); }
  .s-on { color: var(--success); }
  .s-on .led { background: var(--success); }
  .s-quiet { color: var(--accent-ink); }
  .s-quiet .led { background: var(--accent-ink); }
  .s-warn { color: var(--warn); }
  .s-warn .led { background: var(--warn); }
  .hint { margin: 0.4rem 0 0; font-size: var(--fs-body-sm); color: var(--text-muted); }
  .detail { min-width: 0; border: 1px solid var(--line-strong); padding: 1.1rem 1.2rem 0; }

  .empty { border: 1px dashed var(--line-strong); padding: 1.25rem 1.4rem; }
  .empty h2 { margin: 0 0 0.5rem; font-family: var(--font-display); font-weight: 800; font-size: 1.3rem; }
  .empty ol { margin: 0; padding-left: 1.2rem; line-height: 1.7; color: var(--text-secondary); }

  .stack { display: flex; flex-direction: column; gap: 0.6rem; }
  .lead { margin: 0 0 0.4rem; font-size: var(--fs-body); color: var(--text-secondary); max-width: 52rem; }
  .empty-line { margin: 0; color: var(--text-muted); font-size: var(--fs-body-sm); }
  .addbox.open { border: 1px solid var(--line-strong); padding: 0.8rem 0.9rem; }
  .addform { display: grid; gap: 0.6rem 1rem; align-items: end; }
  .field { display: flex; flex-direction: column; gap: 0.3rem; }
  .field :is(input, select) { width: 100%; box-sizing: border-box; }
  .addacts { display: flex; gap: 1rem; align-items: center; }

  .how { display: grid; gap: 0.8rem; }
  .how-card { border: 1px solid var(--line-strong); padding: 0.9rem 1rem; }
  .how-card.wide { grid-column: 1 / -1; }
  .how-card h3 { margin: 0 0 0.35rem; font-family: var(--font-display); font-weight: 800; font-size: 1.05rem; }
  .how-card p { margin: 0; font-size: var(--fs-body-sm); color: var(--text-secondary); line-height: 1.55; }
  .caps { margin: 0.8rem 0 0; display: grid; gap: 0.6rem 1.25rem; }
  .caps dt { font-weight: 600; font-size: var(--fs-body-sm); }
  .caps dd { margin: 0.1rem 0 0; font-size: var(--fs-body-sm); color: var(--text-secondary); }
  .tag { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--accent-ink); border: 1px solid var(--accent-ink); padding: 0 0.3rem; border-radius: 2px; font-weight: 400; }

  @media (max-width: 820px) {
    .split { grid-template-columns: minmax(0, 1fr); }
    .glist { position: static; flex-direction: row; overflow-x: auto; padding-bottom: 0.3rem; }
    .gitem { min-width: 13rem; }
    .hint { display: none; }
    .detail { padding: 0.9rem 0.9rem 0; }
  }
</style>
