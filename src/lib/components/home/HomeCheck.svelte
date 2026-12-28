<script lang="ts">
  /**
   * What jkai made of this page, under its title: how much it checked, what it
   * left out and what it doubts, each with its reason and the thing it goes
   * against. His word ends it, takes effect at once, and is remembered. Fed by
   * `/home/+layout.server.ts`; nothing shows to anyone but the owner.
   */
  import { invalidateAll } from '$app/navigation';
  import { page } from '$app/state';
  import type { Check } from '$lib/home/presence/checked';
  import { clock, dayLabel } from './people/format';

  type Item = Pick<Check, 'id' | 'text' | 'verdict' | 'why' | 'because' | 'by' | 'held'>;
  const read = $derived(page.data.homeCheck as { at: string; total: number; down: boolean; items: Item[] } | null | undefined);
  const held = $derived(read?.items.filter((c) => c.held) ?? []);
  const doubts = $derived(read?.items.filter((c) => !c.held && c.verdict !== 'ok') ?? []);
  const yours = $derived(read?.items.filter((c) => c.by === 'john' && c.verdict === 'ok') ?? []);
  const today = $derived(read ? dayLabel(read.at) === dayLabel(new Date()) : false);

  let busy = $state<string | null>(null);
  let failed = $state<string | null>(null);
  async function say(id: string, right: boolean) {
    busy = id;
    failed = null;
    try {
      const res = await fetch('/api/home/checks', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id, right }) });
      if (!res.ok) failed = ((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? 'That did not save. Try again.';
      else await invalidateAll();
    } catch {
      failed = 'That did not save. Try again.';
    } finally {
      busy = null;
    }
  }
</script>

{#snippet row(c: Item)}
  <li>
    <p class="said">{c.text}</p>
    <p class="why">{c.why}{#if c.because} <span>Goes against: “{c.because}”</span>{/if}</p>
    <p class="acts">
      {#if c.by !== 'john' || c.verdict !== 'ok'}<button type="button" disabled={busy === c.id} onclick={() => say(c.id, true)}>It’s right</button>{/if}
      {#if c.by !== 'john' || c.verdict === 'ok'}<button type="button" disabled={busy === c.id} onclick={() => say(c.id, false)}>It’s wrong</button>{/if}
    </p>
  </li>
{/snippet}

{#if read}
  <aside class="hc" aria-label="Checked by jkai">
    {#if read.items.length}
      <details>
        <summary><strong>Checked by jkai</strong> {today ? clock(read.at) : dayLabel(read.at)} · {read.total} {read.total === 1 ? 'thing' : 'things'}{#if held.length}{' · '}<b>{held.length} left out</b>{/if}{#if doubts.length}{' · '}<b>{doubts.length} in doubt</b>{/if}{read.down ? ' · part of this page did not answer' : ''}</summary>
        <div class="body">
          {#if failed}<p class="why" role="alert">{failed}</p>{/if}
          {#if held.length}<h2>Left out of the page</h2><ul>{#each held as c (c.id)}{@render row(c)}{/each}</ul>{/if}
          {#if doubts.length}<h2>Still shown, and in doubt</h2><ul>{#each doubts as c (c.id)}{@render row(c)}{/each}</ul>{/if}
          {#if yours.length}<h2>You said these are right</h2><ul>{#each yours as c (c.id)}{@render row(c)}{/each}</ul>{/if}
        </div>
      </details>
    {:else}
      <p class="fine"><strong>Checked by jkai</strong> {today ? clock(read.at) : dayLabel(read.at)} · {read.total ? `${read.total} ${read.total === 1 ? 'thing' : 'things'}, nothing against what it knows` : read.down ? '' : 'nothing on this page to check'}{read.down ? `${read.total ? ' · ' : ''}part of this page did not answer, and was not checked` : ''}</p>
    {/if}
  </aside>
{/if}

<style>
  .hc {
    padding: 0 clamp(20px, 3vw, 44px);
    border-bottom: 1px solid var(--line);
    background: var(--bg);
    font-size: var(--fs-body-sm);
  }
  summary,
  .fine {
    margin: 0;
    padding: 10px 0;
    font: var(--fs-label) var(--font-mono);
    color: var(--text-secondary);
  }
  summary {
    cursor: pointer;
  }
  summary:focus-visible,
  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  summary strong,
  .fine strong,
  summary b {
    color: var(--text-primary);
  }
  .body {
    max-width: 1100px;
    padding-bottom: 16px;
  }
  h2 {
    margin: 12px 0 0;
    font: 600 var(--fs-label) var(--font-mono);
    text-transform: uppercase;
    letter-spacing: 0.08em;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li {
    padding: 10px 0;
    border-bottom: 1px solid var(--line);
  }
  p {
    margin: 0;
  }
  .said {
    font-size: var(--fs-body);
  }
  .why {
    margin-top: 3px;
    color: var(--text-secondary);
  }
  .why span {
    color: var(--text-muted);
  }
  .acts {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 18px;
    margin-top: 6px;
  }
  button {
    min-height: 32px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--accent-text);
    font: 600 var(--fs-body-sm) var(--font-body);
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.5;
  }
</style>
