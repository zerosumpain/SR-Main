<script lang="ts">
  import { byDay, fullDate, ago } from '$lib/research/words/run';
  import type { ViewProps } from './view';

  let { run, go, openSource }: ViewProps = $props();

  const days = $derived(byDay(run.updates));
  const numbers = $derived(new Map(run.sources.map((s) => [s.id, s.number])));
  const findings = $derived(new Set(run.findings.filter((f) => !f.dismissed && !f.isCounter).map((f) => f.id)));
  const KIND: Record<string, string> = { finding: 'Finding', 'changed-mind': 'The answer changed', 'page-changed': 'A page changed', answer: 'Answer', gap: 'Gap', note: 'Note' };
</script>

<h2 tabindex="-1">What’s new</h2>
<div aria-live="polite">
  {#if !days.length}
    <div class="empty">
      <p>{run.engine !== 'steps' ? 'A quick run is made once, so nothing is added to it later.' : run.live ? 'Nothing yet. New findings, changed pages and changes to the answer are listed here as they arrive.' : 'Nothing was recorded while it ran.'}</p>
      <button type="button" class="btn" onclick={() => go('answer')}>Read the answer</button>
    </div>
  {/if}
  {#each days as d (d.day)}
    <h3>{d.day}</h3>
    <ul>
      {#each d.items as u (u.id)}
        <li class:fresh={u.isNew}>
          <p class="meta">
            {#if u.isNew}<strong class="flag">New</strong>{/if}
            <span>{KIND[u.kind] ?? 'Note'}</span>
            <time datetime={u.at} title={fullDate(u.at)}>{ago(u.at)}</time>
          </p>
          <p class="head">{u.headline}</p>
          {#if u.body}<p>{u.body}</p>{/if}
          <p class="acts">
            {#each u.factIds.filter((id) => findings.has(id)).slice(0, 1) as id (id)}
              <button type="button" class="link" onclick={() => go('answer', `f-${id}`)}>See the finding<span class="sr-only">: {u.headline}</span></button>
            {/each}
            {#each u.sourceIds.map((id) => numbers.get(id)).filter((n) => n !== undefined) as n (n)}
              <button type="button" class="link" onclick={() => openSource(n)}>Source {n}</button>
            {/each}
          </p>
        </li>
      {/each}
    </ul>
  {/each}
</div>

<style>
  h2 { margin: 0 0 16px; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-title-section); letter-spacing: var(--tracking-heading); line-height: var(--lh-title); }
  h2:focus { outline: none; }
  h3 { margin: 24px 0 8px; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-num-md); letter-spacing: -0.04em; }
  ul { display: grid; gap: var(--tile-gap); grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr)); margin: 0; padding: 0; list-style: none; }
  li { min-width: 0; padding: 14px 16px 6px; border: 1px solid var(--line-strong); border-radius: var(--radius-card); overflow-wrap: anywhere; }
  li.fresh { border-left: 4px solid var(--accent); }
  p { margin: 0 0 8px; font-size: var(--fs-body-sm); line-height: 1.5; }
  .meta { display: flex; flex-wrap: wrap; gap: 4px 10px; font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-secondary); }
  .flag { color: var(--accent-text); }
  .head { font-weight: 600; }
  .acts { display: flex; flex-wrap: wrap; gap: 0 16px; }
  .acts:empty { display: none; }
  .link { min-height: 44px; min-width: 44px; padding: 0; border: 0; background: none; color: var(--text-primary); font: inherit; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
  .link:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .empty { padding: 20px; border: 1px dashed var(--line-strong); border-radius: var(--radius-card); }
  .btn { min-height: 44px; }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
</style>
