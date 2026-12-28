<script lang="ts">
  // One thing a note led to, as a tile. It opens what it made, or the note.
  import { stamp } from '$lib/daydream/format';
  import { OUTCOME_STATE, type Outcome } from '$lib/daydream/outcomes';

  let { o, onnote }: { o: Outcome; onnote: (id: string) => void } = $props();
  const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/London' });
  const said = $derived(o.what && o.what !== o.kind ? o.what : (o.note?.title ?? o.kind));
  const noteHref = $derived(o.note ? `/jkai/daydreams?note=${encodeURIComponent(o.note.id)}` : null);
  function note(e: MouseEvent) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || !o.note) return;
    e.preventDefault();
    onnote(o.note.id);
  }
</script>

<article class="out" data-ground="olive">
  <p class="top"><span>{o.kind}</span><span class="state">{OUTCOME_STATE[o.state]}</span></p>
  <h3>{#if noteHref}<a href={noteHref} onclick={note}>{said}</a>{:else if o.href}<a href={o.href}>{said}</a>{:else}{said}{/if}</h3>
  {#if o.result}<p class="r">{o.result}</p>{/if}
  <div class="under">
    <p class="meta"><span title={stamp(o.at)}>{DAY.format(new Date(o.at))}</span>{#if o.note && said !== o.note.title}<span class="from">From: {o.note.title}</span>{/if}</p>
    <div class="acts">
      {#if o.href}<a class="cta sm" href={o.href}>{o.kind === 'Tracker' ? 'See how it is going' : 'Open it'}</a>{/if}
      {#if noteHref}<a class="btn sm" href={noteHref} onclick={note}>The note</a>{/if}
    </div>
  </div>
</article>

<style>
  .out {
    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 190px;
    padding: 16px 18px 14px;
  }
  .out:is(:hover, :focus-within) {
    outline: 2px solid var(--text-primary);
    outline-offset: -2px;
  }
  .top,
  .meta {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    margin: 0;
    font-size: var(--fs-label);
    color: var(--text-secondary);
  }
  .state {
    font-weight: 700;
    color: var(--text-primary);
  }
  h3 {
    margin: 12px 0 8px;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-body-lg);
    line-height: 1.2;
    letter-spacing: var(--tracking-display);
    text-transform: none;
    color: var(--text-primary);
    overflow-wrap: anywhere;
  }
  h3 a {
    color: inherit;
    text-decoration: none;
  }
  h3 a::after {
    content: '';
    position: absolute;
    inset: 0;
  }
  h3 a:focus-visible {
    outline: none;
  }
  h3 a:focus-visible::after {
    outline: 3px solid var(--accent);
    outline-offset: -3px;
  }
  .r {
    display: -webkit-box;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
    margin: 0 0 12px;
    font-size: var(--fs-body-sm);
    line-height: 1.45;
    overflow-wrap: anywhere;
  }
  .under {
    position: relative;
    z-index: 1;
    display: grid;
    align-items: end;
    margin-top: auto;
    pointer-events: none;
  }
  .under > * {
    grid-area: 1 / 1;
  }
  .meta {
    justify-content: flex-start;
  }
  .meta,
  .meta > * {
    min-width: 0;
  }
  .meta > :first-child {
    flex: none;
  }
  .from {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .acts {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    opacity: 0;
    transition: opacity var(--t-fast) var(--ease-out);
  }
  .out:is(:hover, :focus-within) .acts {
    opacity: 1;
    pointer-events: auto;
  }
  .out:is(:hover, :focus-within) .meta {
    visibility: hidden;
  }
  @media (hover: none) {
    .under {
      gap: 10px;
    }
    .under > * {
      grid-area: auto;
    }
    .acts {
      opacity: 1;
      pointer-events: auto;
    }
    .acts > a {
      min-height: 44px;
    }
    .out:is(:hover, :focus-within) .meta {
      visibility: visible;
    }
  }
</style>
