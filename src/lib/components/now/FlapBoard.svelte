<script lang="ts">
  // The most discussed stories of the day, on a split-flap board. The flaps
  // are a picture: the title is a real link in ordinary case, read out as it
  // was written, and printed under the flaps whenever they had to cut it
  // short. With no JavaScript the board is simply that list of titles.
  import { onMount } from 'svelte';
  import type { NowNews } from '$lib/now/now';
  import { boardRows, countFlaps, COUNT_FLAPS, flaps, flapsAcross, lamps, lampWorth, MAX_ROWS } from '$lib/now/flaps';
  import { eachWords, full, plural } from '$lib/now/maths';
  import { useStage } from '$lib/now/stage.svelte';
  import Drawing from './Drawing.svelte';
  import Key from './Key.svelte';
  import Poster from './Poster.svelte';

  /** Null when the news isn't answering. */
  let { talked }: { talked: NowNews['talked'] | null } = $props();

  const stage = useStage();
  let width = $state(1440);
  let face = $state('monospace');
  const cols = $derived(flapsAcross(width));
  const most = $derived(Math.max(0, ...(talked ?? []).map((s) => s.comments)));
  const lines = $derived(
    (talked ?? []).map((s, line) => {
      const set = boardRows(s.title, cols, width > 1120 ? 2 : MAX_ROWS);
      return {
        ...s,
        ...set,
        data: { rows: set.rows, cols, line, face },
        count: { rows: [countFlaps(s.comments)], cols: COUNT_FLAPS, line, count: true, face },
        lamps: { comments: s.comments, most, line, hides: true },
      };
    }),
  );
  /** What the board says when there is nothing to say. */
  const hush = $derived(boardRows('No arguments. Delays expected.', cols).rows);
  /** One line at a time turns itself over, down the board and round again. Not while the page is held still. */
  let nudges = $state(0);
  $effect(() => {
    if (!stage?.live || stage.held) return;
    const id = setInterval(() => nudges++, 2600);
    return () => clearInterval(id);
  });
  const nudged = (line: number, of: number) => Math.floor((nudges + of - 1 - line) / of);
  onMount(() => {
    // Once the face is in, so a board that is held still is not left in the wrong one.
    void document.fonts.ready.then(() => (face = getComputedStyle(document.documentElement).getPropertyValue('--font-mono').trim() || 'monospace'));
  });
</script>

<svelte:window bind:innerWidth={width} />

<Poster id="talk" ground="orange" label="Most discussed, yesterday" tall={lines.length > 2} quiet={talked ? null : 'The board is blank until the news comes back.'}>
  {#snippet key()}
    {#if most && stage?.live}
      <Key colour="ink" round><span class="wide">{eachWords('lamp', lampWorth(most, false), 'comment', 'comments')}</span><span class="phone">{eachWords('lamp', lampWorth(most, true), 'comment', 'comments')}</span></Key>
    {/if}
  {/snippet}
  <h3 class="title">What everyone is arguing about</h3>
  {#if lines.length}
    <div class="board" data-cut-from data-cut-to="board" data-cut-part="board" style="--cols: {cols}">
      <!-- Not an <ol>: a cut takes those away as words, and the flaps are the drawing. -->
      <div role="list" class="list" data-cut-part="list">
        {#each lines as s (s.url)}
          <div role="listitem" class="one">
            <a href={s.url} rel="noopener external nofollow">
              {#if stage?.live && s.rows.length}
                <span class="flaps" style="--rows: {s.rows.length}"><Drawing painting={flaps} data={{ ...s.data, nudge: nudged(s.data.line, lines.length) }} /></span>
              {/if}
              <span class:sr-only={stage?.live && s.rows.length && !s.cut} class="written">{s.title}</span>
            </a>
            <div class="side">
              {#if s.comments && stage?.live}<div class="count"><Drawing painting={flaps} data={s.count} /></div>{/if}
              <p class="from">{s.source}{s.comments ? `, ${full(s.comments)} ${plural(s.comments, 'comment')}` : ''}</p>
            </div>
            {#if most && stage?.live}<div class="lamps" data-cut-from="lamp{s.data.line}"><Drawing painting={lamps} data={s.lamps} /></div>{/if}
          </div>
        {/each}
      </div>
    </div>
    <p class="sub">Picked by how many people commented, not by me. The links go to the stories, not to the arguments.</p>
  {:else}
    <p class="say">Nobody is arguing about anything. Give it an hour.</p>
    {#if stage?.live}
      <div class="board hush" data-cut-from data-cut-to="board" data-cut-part="board" style="--cols: {cols}"><div class="flaps" style="--rows: {hush.length}"><Drawing painting={flaps} data={{ rows: hush, cols, line: 0, face, nudge: nudges }} /></div></div>
    {/if}
  {/if}
</Poster>

<style>
  .title { --title: clamp(2.25rem, 5.2cqi, 7rem); }
  .board { --side: 250px; --cell: calc((100cqi - 2 * var(--pad) - 52px - var(--side) - 24px) / var(--cols)); --tall: calc(var(--cell) * 1.42); padding: 4px 26px 10px; background: var(--c-ink); color: var(--c-cream); }
  /* It fades as a whole, and would be drawn again for every step of it. */
  :global([data-cuts]) .list { will-change: opacity; }
  .one { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start; gap: 8px 0; padding: 12px 0 8px; }
  a { display: block; flex: none; width: calc(var(--cell) * var(--cols)); max-width: 100%; color: inherit; text-decoration: none; }
  a:focus-visible { outline-color: var(--c-cream) !important; }
  .flaps { display: block; width: calc(var(--cell) * var(--cols)); max-width: 100%; height: calc(var(--tall) * var(--rows)); }
  .hush { padding-block: 26px; }
  .side { flex: none; width: var(--side); display: grid; justify-items: end; gap: 6px; text-align: right; }
  .count { width: calc(var(--cell) * 5); height: var(--tall); }
  .written:not(:global(.sr-only)) { display: block; margin-top: 8px; font-size: var(--fs-body); line-height: 1.4; overflow-wrap: anywhere; }
  a:hover .written { text-decoration: underline; }
  a:hover .flaps { outline: 2px solid var(--c-orange); outline-offset: 4px; }
  .from { margin: 0; font-size: var(--fs-body-sm); line-height: 1.3; color: color-mix(in srgb, var(--c-cream) 82%, var(--c-ink)); overflow-wrap: anywhere; }
  .lamps { flex: 0 0 100%; height: 12px; }
  .phone { display: none; }
  @media (max-width: 1120px) {
    .board { --side: 190px; }
  }
  @media (max-width: 820px) {
    .board { --cell: calc((100cqi - 2 * var(--pad)) / 18); --tall: calc(var(--cell) * 1.62); margin-inline: calc(var(--pad) * -1); padding: 6px var(--pad) 10px; }
    a { width: 100%; }
    .side { display: flex; align-items: center; gap: 14px; width: 100%; text-align: left; }
    .count { flex: none; }
    .one { gap: 9px 14px; padding: 14px 0 10px; }
    .wide { display: none; }
    .phone { display: inline; }
  }
</style>
