<script lang="ts">
  // One merged pull request: whether it is live, and the way back.
  import { ORIGIN, stillLanding, type Gone } from '$lib/releases/desk';
  import { shortDate } from '$lib/releases/seam';
  import type { DeskAct } from './desk-act';

  let { gone: g, now, busy, act }: { gone: Gone; now: string; busy: boolean; act: (what: DeskAct) => Promise<boolean> } = $props();
  let ask = $state(false);
  let working = $state(false);

  const p = $derived(g.pull);
  const when = (iso: string) => {
    const day = iso.slice(0, 10) === now.slice(0, 10) ? '' : `${shortDate(iso.slice(0, 10))}, `;
    return `${day}${iso.slice(11, 16)}`;
  };
  async function back() {
    working = true;
    if (await act({ action: 'revert', repo: p.repo, number: p.number })) ask = false;
    working = false;
  }
</script>

<li class="row">
  <p class="state">
    {#if g.release}<b>Live</b><a href="/releases?q={encodeURIComponent(g.release.version)}#release-log">{when(g.release.at)}</a>
    {:else if stillLanding(g, Date.parse(now))}<b class="wait">Landing</b><span>merged {when(p.mergedAt ?? now)}</span>
    {:else}<b class="wait">Merged</b><span>no release seen</span>{/if}
  </p>
  <div class="words">
    <h3><a href={p.url} target="_blank" rel="noopener">{g.title}</a></h3>
    <p class="facts">
      <b>{p.repo.split('/').pop()}</b><span>#{p.number}</span>
      {#if g.origin !== 'change'}{#if g.home}<a href={g.home}>{ORIGIN[g.origin].means}</a>{:else}<span>{ORIGIN[g.origin].means}</span>{/if}{/if}
      {#if p.touchesSchema}<span class="tag t-watch">Changed the database</span>{/if}
    </p>
    {#if ask}
      <div class="ask" role="group" aria-label="Roll back {g.title}">
        <p>This opens a pull request that undoes it. Nothing changes until you merge that one.{#if p.touchesSchema}{' '}It changed the database, and that stays changed.{/if}</p>
        <button type="button" class="cta" disabled={busy} onclick={back}>{working ? 'Working…' : 'Open the rollback'}</button>
        <button type="button" class="btn" disabled={working} onclick={() => (ask = false)}>Not now</button>
      </div>
    {/if}
  </div>
  <div class="do">
    {#if p.revertedBy}<a class="link" href={p.revertedBy.url} target="_blank" rel="noopener">{p.revertedBy.merged ? 'Rolled back' : 'Rollback open'} in #{p.revertedBy.number}</a>
    {:else if !ask}<button type="button" class="btn sm" disabled={busy} onclick={() => (ask = true)} aria-label="Roll back {g.title}">Roll back</button>{/if}
  </div>
</li>

<style>
  .row { display: flex; align-items: flex-start; gap: 8px 18px; padding: 13px 0; border-top: 1px solid var(--line-strong); font-size: var(--fs-label); }
  p { margin: 0; }
  .state { flex: none; display: grid; width: 6.25rem; line-height: 1.4; font-variant-numeric: tabular-nums; color: var(--text-secondary); }
  .state b { font-size: var(--fs-body-sm); color: var(--success); }
  .state .wait { color: var(--text-primary); }
  a { color: var(--accent-ink); text-underline-offset: 3px; }
  .words { flex: 1; min-width: 0; }
  h3 { margin: 0; font-family: var(--font-body); font-size: var(--fs-body); font-weight: 700; line-height: 1.3; letter-spacing: 0; text-transform: none; overflow-wrap: anywhere; }
  h3 a { color: var(--text-primary); text-decoration: none; }
  h3 a:hover { text-decoration: underline; text-decoration-thickness: 2px; }
  .facts { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 16px; margin-top: 4px; color: var(--text-muted); }
  .facts b { color: var(--text-primary); }
  .do { flex: none; }
  .ask { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 12px; padding: 14px; background: var(--surface-sunken); border-left: 6px solid var(--accent); line-height: 1.5; }
  .ask p { flex: 1 0 100%; }
  @media (max-width: 640px) {
    .row { flex-wrap: wrap; }
    .state { display: flex; flex: 1; gap: 10px; align-items: baseline; width: auto; }
    .words { order: 1; flex: 1 0 100%; }
  }
</style>
