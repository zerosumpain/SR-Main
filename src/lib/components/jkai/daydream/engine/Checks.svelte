<script lang="ts">
  // The second look at each note, newest first: what it was accused of, what was
  // found, and which way it went. A stroke through a doubt means the note came
  // through it; a solid block is what sank it.
  import { stamp } from '$lib/daydream/format';
  import type { NoteCheck } from '$lib/daydream/looks';

  let { checks }: { checks: Array<NoteCheck & { at: string }> } = $props();

  const head = (c: NoteCheck) => (c.went === 'held' ? 'Knocked down' : c.went === 'tell' && c.verdict === 'holds' ? 'It stood' : 'Not settled');
  const sub = (c: NoteCheck) =>
    c.went === 'held' ? (c.verdict === 'wrong' ? 'It was wrong' : 'True, and not worth your time') : c.went === 'page' ? 'On the page, and it did not interrupt you' : c.verdict === 'holds' ? 'Right, and it matters' : 'A date was close, so you were told anyway';
  let shown = $state(6);
</script>

<ol class="checks">
  {#each checks.slice(0, shown) as c (c.id)}
    <li>
      <div class="went" data-went={c.went === 'tell' && c.verdict !== 'holds' ? 'page' : c.went}><strong>{head(c)}</strong><span>{sub(c)}</span></div>
      <div class="what">
        <h3>{#if c.went === 'held'}{c.title}{:else}<a href="/jkai/daydreams?note={encodeURIComponent(c.id)}">{c.title}</a>{/if}</h3>
        <p>{c.why}</p>
        {#if c.doubts.length}
          <ul>
            {#each c.doubts as d, i (i)}<li class:sank={!d.survives}><i aria-hidden="true"></i><span><b>{d.doubt}</b> {d.finding}<span class="sr-only">{d.survives ? ' The note came through this.' : ' This counted against it.'}</span></span></li>{/each}
          </ul>
        {/if}
        <small>{stamp(c.at)}{#if c.opened}{' · '}read {c.opened === 1 ? 'the whole email' : `${c.opened} whole emails`}{/if}</small>
      </div>
    </li>
  {/each}
</ol>
{#if checks.length > shown}<button type="button" class="btn" onclick={() => (shown = 100)}>Show all {checks.length}</button>{/if}

<style>
  .checks, ul { margin: 0; padding: 0; list-style: none; }
  .checks > li { display: grid; gap: 4px; margin-bottom: 12px; color: var(--c-ink); }
  .went { display: flex; flex-direction: column; gap: 4px; padding: 14px 16px; background: var(--c-cream); }
  .went[data-went='tell'] { background: var(--c-ink); color: var(--c-paper); }
  .went[data-went='held'] { background: var(--c-orange); }
  .went strong { font: var(--font-display-weight) 1.7rem / 1.02 var(--font-display); letter-spacing: var(--tracking-title); }
  .went span { font-size: var(--fs-label); font-weight: 600; }
  .what { min-width: 0; padding: 14px 16px; background: var(--c-cream); overflow-wrap: anywhere; }
  h3 { margin: 0 0 4px; font: 700 var(--fs-body) / 1.35 var(--font-body); letter-spacing: 0; }
  h3 a { color: inherit; }
  p { margin: 0; line-height: 1.5; }
  ul { margin: 10px 0; }
  ul li { display: grid; grid-template-columns: 12px minmax(0, 1fr); gap: 10px; padding: 7px 0; border-top: 1px solid color-mix(in srgb, var(--c-ink) 25%, transparent); font-size: var(--fs-body-sm); line-height: 1.45; }
  i { width: 12px; height: 12px; margin-top: 0.3em; box-shadow: inset 0 0 0 2px var(--c-ink); }
  .sank i { background: var(--c-orange); }
  small { font-size: var(--fs-label); }
  @media (min-width: 760px) { .checks > li { grid-template-columns: 230px minmax(0, 1fr); } }
</style>
