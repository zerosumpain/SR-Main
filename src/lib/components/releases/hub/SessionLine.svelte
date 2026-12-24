<script lang="ts">
  // The Claude Code session some of a day's releases came out of, over them.
  // One line until it is opened; then where its money went, and its steps.
  import { full, plural } from '$lib/now/maths';
  import { usdToGbp } from '$lib/utils/cost-format';
  import type { ReleaseSession } from '$lib/releases/sessions.server';

  let { session }: { session: ReleaseSession } = $props();

  function money(usd: number | null): string {
    if (usd === null) return 'not known';
    const n = usdToGbp(usd);
    if (n === 0) return '0p';
    return n >= 1 ? `£${n.toFixed(2)}` : `${(n * 100).toFixed(1)}p`;
  }

  const PAINT: Record<string, string> = { request: 'pale', design: 'petrol', plan: 'olive', result: 'orange', fixes: 'burnt' };
  const paint = (stage: string) => `var(--c-${PAINT[stage] ?? 'leaf'})`;
  const total = $derived(session.stages.reduce((n, s) => n + (s.costUsd ?? 0), 0));
  /** What a tool said back is not a step anybody took. */
  const steps = $derived(session.stages.filter((s) => !/^\s*</.test(s.title ?? '')));
  /** Where the money went, by kind of step, in the order they first came. */
  const split = $derived.by(() => {
    const by = new Map<string, { n: number; cost: number }>();
    for (const s of session.stages) {
      const row = by.get(s.stage) ?? { n: 0, cost: 0 };
      by.set(s.stage, { n: row.n + 1, cost: row.cost + (s.costUsd ?? 0) });
    }
    return [...by.entries()].map(([stage, v]) => ({ stage, ...v }));
  });
</script>

<details class="session">
  <summary>
    <span class="by">Built in</span>
    <strong>{session.title ?? 'an untitled session'}</strong>
    <span class="cost" title={session.costKnown ? 'Estimated at API list prices' : 'Part of this session has no price'}>{session.costKnown ? '' : 'at least '}{money(session.estCostUsd)}</span>
  </summary>
  <div class="in">
    <p>
      {session.project}, {full(session.messageCount)} {plural(session.messageCount, 'message')}, {full(session.toolCallCount)} {plural(session.toolCallCount, 'tool call')}{#if session.pullRequests.length}. Pull {plural(session.pullRequests.length, 'request')}
        {#each session.pullRequests as pr, i (pr)}{i ? ', ' : ''}<a href="https://github.com/zerosumpain/SR-Main/pull/{pr}" rel="noreferrer">#{pr}</a>{/each}{/if}
    </p>
    {#if total > 0}
      <div class="bar" aria-hidden="true">{#each split as s (s.stage)}<i style="flex-grow: {(s.cost / total) * 100}; background: {paint(s.stage)}"></i>{/each}</div>
      <ul class="split">
        {#each split as s (s.stage)}<li><i style="background: {paint(s.stage)}" aria-hidden="true"></i>{s.stage} <b>{money(s.cost)}</b></li>{/each}
      </ul>
    {/if}
    {#if steps.length}
      <ol>
        {#each steps as s (s.ordinal)}
          <li><span class="stage">{s.stage}</span><span>{s.title ?? 'Untitled'}</span><span class="cost">{money(s.costUsd)}</span></li>
        {/each}
      </ol>
    {/if}
  </div>
</details>

<style>
  .session { background: var(--surface-sunken); border-bottom: 1px solid var(--line-strong); }
  .session + :global(.session) { border-top: 0; }
  summary { position: relative; display: flex; align-items: baseline; gap: 10px 18px; padding: 10px 14px; font-size: var(--fs-label); line-height: 1.4; list-style: none; cursor: pointer; }
  summary::-webkit-details-marker { display: none; }
  summary:hover strong { text-decoration: underline; text-underline-offset: 3px; }
  summary:focus-visible { outline: 3px solid var(--accent); outline-offset: -3px; }
  .by { flex: none; width: calc(8.25rem - 14px); color: var(--text-muted); }
  strong { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .cost { flex: none; font-variant-numeric: tabular-nums; }
  .in { padding: 4px 14px 18px calc(8.25rem + 18px); font-size: var(--fs-label); line-height: 1.5; }
  p { margin: 0 0 14px; color: var(--text-secondary); }
  a { color: var(--accent-ink); }
  .bar { display: flex; gap: 2px; height: 18px; }
  .bar i { flex: 0 1 0; min-width: 0; }
  .split { display: flex; flex-wrap: wrap; gap: 4px 20px; margin: 8px 0 14px; padding: 0; list-style: none; }
  .split li { display: inline-flex; align-items: center; gap: 7px; font-variant-numeric: tabular-nums; }
  .split i { width: 10px; height: 10px; }
  ol { max-height: 320px; overflow-y: auto; margin: 0; padding: 0; list-style: none; border-top: 1px solid var(--line-strong); }
  ol li { display: flex; gap: 14px; padding: 6px 0; border-bottom: 1px solid var(--line-hair); }
  ol li span:nth-child(2) { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .stage { flex: none; width: 4.5rem; color: var(--text-muted); }
  @media (max-width: 760px) {
    summary { flex-wrap: wrap; }
    .by { width: auto; }
    strong { order: 1; flex: 1 0 100%; }
    summary .cost { margin-inline-start: auto; }
    .in { padding-left: 14px; }
  }
</style>
