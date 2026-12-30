<script lang="ts">
  // Sunday's round-up (`$lib/brain/roundup`), as it was put together.
  import type { RoundUp } from '$lib/brain/roundup';

  let { round, open }: { round: RoundUp; open: boolean } = $props();
  const day = $derived(new Date(round.at).toLocaleDateString('en-GB', { timeZone: 'Europe/London', weekday: 'long', day: 'numeric', month: 'long' }));
</script>

<details class="round" {open}>
  <summary>Your week with jkai, {day}</summary>

  {#each round.ambitions as a (a.id)}
    <section>
      <h3>{a.words}</h3>
      {#each a.lines as line, i (i)}<p>{line}</p>{/each}
      {#if a.notes.length}
        <ul>{#each a.notes as n (n.id)}<li><a href={n.href}>{n.title}</a></li>{/each}</ul>
      {/if}
    </section>
  {/each}

  {#if round.plans.length}
    <section>
      <h3>Other plans</h3>
      {#each round.plans as line, i (i)}<p>{line}</p>{/each}
    </section>
  {/if}

  {#if round.best.length}
    <section>
      <h3>Also worth a read</h3>
      <ul>{#each round.best as n (n.id)}<li><a href={n.href}>{n.title}</a></li>{/each}</ul>
      {#if round.more}<p>{round.more} more on the list below.</p>{/if}
    </section>
  {/if}

  {#each round.site as line, i (i)}<p>{line}</p>{/each}
  {#if round.mail}<p><a href="/jkai/daydreams/mail">{round.mail} from your mail, in the Mail room.</a></p>{/if}
</details>

<style>
  .round {
    border: 1px solid var(--line-strong);
    padding: 12px 16px;
    margin-bottom: 16px;
  }
  summary {
    cursor: pointer;
    font-weight: 600;
  }
  section {
    margin-top: 14px;
  }
  h3 {
    margin: 0 0 4px;
    font-size: 1rem;
  }
  p,
  ul {
    margin: 4px 0;
  }
  ul {
    padding-left: 18px;
  }
</style>
