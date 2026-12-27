<script lang="ts">
  // How daydream works: the four stages every note moves through, each with its
  // live count. At the foot of the page and folded: it explains the notes, and
  // the notes come first.
  import { STAGES, STAGE_EXPLAIN, STAGE_LABEL, type Stage } from '$lib/daydream/think/explain';

  interface Props {
    counts: Record<Stage, number>;
    /** Words under each count. */
    captions: Record<Stage, string>;
    /** How often it asks its question: "Every 4 hours". */
    every: string;
    hours: [string, string];
  }
  let { counts, captions, every, hours }: Props = $props();
</script>

<details>
  <summary>How daydream works</summary>
  <p class="intro">{every}, from {hours[0]} to {hours[1]}, jkai takes one part of your life (health, home, mail, chats, diary, money, or something worth reading) and looks for one thing worth telling you. Then a second look reads the sources again and tries to knock it down, and you see what is left. It only reads. Nothing happens until you say so, apart from the few steps you have let it take by itself.</p>
  <ol class="sr-grid" data-kind="cols">
    {#each STAGES as s, i (s)}
      <li>
        <p class="name"><span>{i + 1}</span> {STAGE_LABEL[s]}</p>
        <p class="count"><strong>{counts[s]}</strong> {captions[s]}</p>
        <p class="explain">{STAGE_EXPLAIN[s]}</p>
      </li>
    {/each}
  </ol>
</details>

<style>
  details {
    border-top: 1px solid var(--line);
    border-bottom: 1px solid var(--line);
    padding: 12px 0;
  }
  summary {
    font-weight: 600;
    cursor: pointer;
  }
  summary:hover {
    color: var(--accent-text);
  }
  summary:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 3px;
  }
  .intro {
    margin: 12px 0 18px;
    line-height: 1.6;
  }
  ol {
    display: grid;
    --cols: 4;
    --cols-phone: 1;
    gap: 18px 28px;
    margin: 0 0 8px;
    padding: 0;
    list-style: none;
  }
  li {
    min-width: 0;
  }
  li p {
    margin: 0;
    font-size: var(--fs-body-sm);
    line-height: 1.5;
  }
  .name {
    padding-bottom: 6px;
    border-bottom: 1px solid var(--line);
    font-weight: 600;
  }
  .name span {
    color: var(--accent-text);
  }
  .count {
    padding: 6px 0;
  }
  .explain,
  .count {
    color: var(--text-secondary);
  }
  .count strong {
    color: var(--text-primary);
  }
</style>
