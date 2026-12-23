<script lang="ts">
  // I decide: every note of the last few weeks as a sheet of paper, on one of three piles.
  // The stamp over the useful pile is mine (lib/paint/piles).
  import { eachWords, full, plural, tally } from '$lib/now/maths';
  import Key from '$lib/components/now/Key.svelte';
  import { MOST, piles } from '../../lib/paint/piles';
  import Living from '../art/Living.svelte';
  import Beat from './Beat.svelte';

  interface Props {
    /** Null when the database isn't answering. */
    notes: { noticed: number; rated: number; useful: number } | null;
    days: number;
  }
  let { notes, days }: Props = $props();

  const list = $derived([
    { name: 'waiting for me', count: Math.max(0, (notes?.noticed ?? 0) - (notes?.rated ?? 0)) },
    { name: 'useful', count: notes?.useful ?? 0 },
    { name: 'not useful', count: Math.max(0, (notes?.rated ?? 0) - (notes?.useful ?? 0)) },
  ]);
  const per = $derived(tally(Math.max(...list.map((p) => p.count)), MOST).per);
  const sheets = $derived(list.map((p) => Math.ceil(p.count / per)) as [number, number, number]);
</script>

<Beat is="decide" ground="cream" value={notes?.noticed ?? null}>
  {#snippet key()}<Key colour="mark" w={26} h={7}>{eachWords('sheet', per, 'note', 'notes')}</Key>{/snippet}
  {#snippet counts()}{plural(notes?.noticed ?? null, 'note')} it wrote me in the last {days} days.{#if notes}{' '}I’ve ruled on {notes.rated}, and {notes.useful} {notes.useful === 1 ? 'was' : 'were'} useful.{/if}{/snippet}
  {#snippet art()}
    <div class="desk">
      <div class="on" data-cut-from>
        <Living painting={piles} data={{ sheets }} says={notes ? `Three piles of paper and a rubber stamp: ${list.map((p) => `${p.count} ${p.name}`).join(', ')}.` : 'Three empty places on a desk. The count isn’t answering.'} />
      </div>
      <ul aria-hidden="true">{#each list as p (p.name)}<li><b>{notes ? full(p.count) : '—'}</b>{p.name}</li>{/each}</ul>
    </div>
  {/snippet}
</Beat>

<style>
  .desk { height: 100%; display: flex; flex-direction: column; }
  .on { flex: 1; min-height: 0; padding-top: 40px; box-sizing: border-box; }
  ul { flex: none; list-style: none; margin: 0; padding: 14px 0 calc(16px + 100lvh - 100svh); display: flex; background: var(--p-text); color: var(--p-ground); }
  li { flex: 1 1 0; min-width: 0; display: grid; gap: 4px; text-align: center; font-size: clamp(0.8125rem, 1.55cqi, 1.375rem); font-weight: 600; line-height: 1.2; }
  b { font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: clamp(2rem, 3.8cqi, 4rem); line-height: 1; letter-spacing: var(--tracking-title); }
  @media (max-width: 820px) {
    .desk { margin-inline: calc(-1 * var(--pad)); height: 480px; }
    ul { padding-bottom: 14px; }
  }
</style>
