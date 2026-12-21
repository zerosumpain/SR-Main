<script lang="ts">
  import type { PageData, ActionData } from './$types';
  import { enhance } from '$app/forms';
  import PageWrap from '$lib/components/admin/PageWrap.svelte';
  import PageHeader from '$lib/components/admin/PageHeader.svelte';
  import TownPicture from './TownPicture.svelte';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  type Group = PageData['groups'][number];
  const HOURS = Array.from({ length: 16 }, (_, i) => i + 6);
  const hourName = (h: number) => (h === 12 ? 'midday' : h < 12 ? `${h}am` : `${h - 12}pm`);

  function status(g: Group): string {
    if (!g.groupOn) return 'jkai is off in this group';
    if (!g.enabled) return 'Not playing';
    if (g.paused) return 'Paused';
    if (g.asleep) return 'Asleep until someone replies';
    if (g.phase === 'lobby') return `Waiting for players, ${g.players.length} in`;
    if (g.phase === 'casting') return 'Asking the casting questions';
    if (g.phase === 'cast') return 'Cast, first episode next morning';
    if (g.phase === 'finished') return `Season ${g.season} finished`;
    return `Day ${g.day} of ${data.seasonDays}${g.dayOpen ? ', waiting for answers' : ', settled'}`;
  }

  const playing = $derived(data.groups.filter((g) => g.enabled && g.groupOn).length);
</script>

<svelte:head><title>Other Lives · WhatsApp</title></svelte:head>

<PageWrap>
  {#snippet head()}
    <PageHeader
      kicker="WhatsApp"
      title="Other Lives"
      sub="A life simulator your group chat plays together. A dilemma each morning, what came of it each evening."
      summary={[{ label: 'Groups playing', value: String(playing), sub: `of ${data.groups.length}`, tone: playing ? 'lit' : null }]}
    />
  {/snippet}

  {#if data.problem}<p class="banner banner-error" role="alert">{data.problem}</p>{/if}

  <section class="nm-sec">
    <div class="nm-sec-hd"><span class="sr-label-tight">How it works</span></div>
    <p class="how">
      Switch it on and the group gets an invitation. People say “I'm in”, someone says “!go”, and six questions later
      everyone has a character. While the game is on, jkai's ordinary chat stops in that group, and the game reads only
      replies to its own messages and lines that start with “!”. Everyone who joins should be 18 or over.
    </p>
  </section>

  {#each data.groups as g (g.jid)}
    <section class="nm-sec">
      <div class="nm-sec-hd"><span class="sr-label-tight">{g.name}</span></div>
      <p class="status" class:on={g.enabled && g.groupOn && !g.paused}>{status(g)}</p>
      {#if g.enabled && g.fails}<p class="how">The last {g.fails === 1 ? 'episode' : `${g.fails} tries at an episode`} did not pass its checks. It tries again every 20 minutes.</p>{/if}
      {#if g.enabled && g.waiting}<p class="how">{g.waiting} message{g.waiting === 1 ? '' : 's'} waiting to send.</p>{/if}

      <form method="POST" action="?/save" use:enhance={() => async ({ update }) => { await update({ reset: false }); }} class="set">
        <input type="hidden" name="jid" value={g.jid} />
        <label class="tick"><input type="checkbox" name="enabled" checked={g.enabled} /> Play in this group</label>
        <label class="tick"><input type="checkbox" name="paused" checked={g.paused} /> Pause</label>
        <label class="field">
          <span>Morning episode</span>
          <select class="nm-text-input" name="openHour" value={g.openHour}>{#each HOURS as h (h)}<option value={h}>{hourName(h)}</option>{/each}</select>
        </label>
        <label class="field">
          <span>Evening outcome</span>
          <select class="nm-text-input" name="settleHour" value={g.settleHour}>{#each HOURS as h (h)}<option value={h}>{hourName(h)}</option>{/each}</select>
        </label>
        <button class="nm-save-btn" type="submit">Save</button>
      </form>
      {#if form?.jid === g.jid}
        {#if 'error' in form && form.error}<p class="err" role="alert">{form.error}</p>{/if}
        {#if 'done' in form && form.done}<p class="how" role="status">{form.done}</p>{/if}
      {/if}

      {#if g.picture}<TownPicture town={g.picture} album={g.album} id={`t${data.groups.indexOf(g)}`} />{/if}

      {#if g.players.length}
        <div class="story">
          <div>
            <span class="sr-label-tight">{g.town || 'Players so far'}</span>
            <ul>
              {#each g.players as p (p.name)}
                <li><strong>{p.character || p.name}</strong>{#if p.job}, {p.job}{/if}{#if p.character}<span class="muted">{` · ${p.name}`}</span>{/if}</li>
              {/each}
            </ul>
            {#if g.ties.length}<ul class="muted">{#each g.ties as t, i (i)}<li>{t}</li>{/each}</ul>{/if}
          </div>
          {#if g.chronicle.length}
            <div>
              <span class="sr-label-tight">Lately</span>
              <ul>{#each g.chronicle as c, i (i)}<li><span class="muted">Day {c.n}</span> {c.line}</li>{/each}</ul>
            </div>
          {/if}
        </div>
      {/if}

      {#if g.enabled}
        <form method="POST" use:enhance class="acts">
          <input type="hidden" name="jid" value={g.jid} />
          <button class="nm-link-btn" type="submit" formaction="?/next" disabled={!!g.command || g.paused || g.phase === 'lobby' || g.phase === 'finished'}>Move the story on now</button>
          <button
            class="nm-link-btn danger"
            type="submit"
            formaction="?/reset"
            disabled={!!g.command}
            onclick={(e) => { if (!confirm(`Clear the town in ${g.name}? Every character and everything that has happened is deleted.`)) e.preventDefault(); }}
          >Start again from nothing</button>
        </form>
      {/if}
    </section>
  {:else}
    <section class="nm-sec"><p class="how">No groups yet. Add jkai's number to a WhatsApp group and have someone say something there.</p></section>
  {/each}
</PageWrap>

<style>
  .how { margin: 0.6rem 0 0; font-size: var(--fs-body-sm); line-height: 1.6; color: var(--text-secondary); max-width: 52rem; }
  .status { margin: 0; font-family: var(--font-mono); font-size: var(--fs-label); color: var(--text-muted); }
  .status.on { color: var(--success); }
  .err { margin: 0.6rem 0 0; color: var(--error); font-size: var(--fs-body-sm); }
  .set { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 1rem 1.5rem; margin-top: 1rem; }
  .tick { display: inline-flex; align-items: center; gap: 0.5rem; min-height: 2.5rem; font-size: var(--fs-body-sm); }
  .field { display: flex; flex-direction: column; gap: 0.3rem; font-size: var(--fs-body-sm); color: var(--text-secondary); }
  .story { display: flex; flex-wrap: wrap; gap: 1.5rem 3rem; margin-top: 1.25rem; padding-top: 1rem; border-top: 1px solid var(--line-hair); }
  .story > div { flex: 1 1 20rem; min-width: 0; }
  .story ul { margin: 0.5rem 0 0; padding: 0; list-style: none; font-size: var(--fs-body-sm); line-height: 1.7; }
  .muted { color: var(--text-muted); }
  .acts { display: flex; flex-wrap: wrap; gap: 1.5rem; margin-top: 1.25rem; }
</style>
