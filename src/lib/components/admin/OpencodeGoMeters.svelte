<script lang="ts">
  /** The three OpenCode Go allowances, drawn alike wherever they appear. */
  import { OPENCODE_GO_WINDOW_LABEL, readingAge, type OpencodeGoUsageView } from '$lib/llm/opencode-go-meter';

  let { usage }: { usage: OpencodeGoUsageView } = $props();

  // A fixed timezone, so the server and the browser write the same words.
  const resets = (at: number) =>
    new Date(at).toLocaleString('en-GB', {
      weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London',
    });
  const age = $derived(readingAge(usage.fetchedAt, Date.now()));
</script>

<dl class="meters">
  {#each usage.windows as w (w.id)}
    <div class="window">
      <dt>{OPENCODE_GO_WINDOW_LABEL[w.id]}</dt>
      <dd>
        <span class="figure">{Math.round(w.usedPercent)}%</span> used
        <span class="track" class:spent={w.limitReached} aria-hidden="true"><i style={`width:${w.usedPercent}%`}></i></span>
        <span class="note">
          {#if w.limitReached}Used up.{/if}
          {#if w.resetAt !== null}Resets {resets(w.resetAt)}{/if}
        </span>
      </dd>
    </div>
  {/each}
</dl>
<p class="note scope">
  These cover everything that uses the key, Wildmind included.{#if age} Read {age}; OpenCode has not answered since.{/if}
</p>

<style>
  .meters { display: grid; grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr)); gap: 1rem 1.5rem; margin: 0 0 0.75rem; }
  .window { min-width: 0; }
  dt { font-family: var(--font-mono); font-size: var(--fs-label); color: var(--text-secondary); }
  dd { margin: 0; font-size: var(--fs-body-sm); color: var(--text-secondary); }
  .figure { font-family: var(--font-display); font-size: var(--fs-num-md); font-weight: var(--font-display-weight, 800); color: var(--text-primary); }
  .track { display: block; height: 8px; margin: 0.35rem 0 0.4rem; background: var(--bg-section); }
  .track i { display: block; height: 100%; background: var(--accent); }
  .track.spent i { background: var(--error); }
  .note { margin: 0; font-size: var(--fs-body-sm); color: var(--text-muted); }
  .scope { margin-bottom: 0.75rem; }
</style>
