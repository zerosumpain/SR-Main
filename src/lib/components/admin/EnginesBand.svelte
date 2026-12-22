<script lang="ts">
  /**
   * The three things that work while John does not: jkai, the workflows and the
   * daydreams. Each says what it did today in a sentence and opens with one
   * press. Owner only, and counts and times only: never the text of a note.
   */
  import { daySentence, whenSentence, type WorkflowDay } from '$lib/workflows-client/day';

  let {
    chat,
    workflows,
    daydreams,
  }: {
    chat: { today: number; last: string | null } | null;
    workflows: WorkflowDay | null;
    daydreams: { week: number; lastAt: string | null; checking: number } | null;
  } = $props();

  const LOST = 'Its record could not be read just now.';
  const London = { timeZone: 'Europe/London' } as const;

  /** "at 14:10" today, "on Thu at 21:04" this week, "on 3 Nov" before that. */
  function ago(iso: string): string {
    return Date.now() - Date.parse(iso) < 6 * 86_400_000
      ? whenSentence(iso)
      : `on ${new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...London })}`;
  }

  const chatLine = $derived.by(() => {
    if (!chat) return LOST;
    if (!chat.last) return 'You have not asked it anything yet.';
    if (!chat.today) return `Nothing asked today. You last wrote ${ago(chat.last)}.`;
    return `${chat.today} ${chat.today === 1 ? 'message' : 'messages'} from you today, the last ${ago(chat.last)}.`;
  });
  const dayLine = $derived.by(() => {
    if (!daydreams) return LOST;
    const parts = [daydreams.week ? `${daydreams.week} ${daydreams.week === 1 ? 'note' : 'notes'} this week.` : 'No notes this week.'];
    if (daydreams.checking) parts.push(`Checking ${daydreams.checking} ${daydreams.checking === 1 ? 'fact' : 'facts'}.`);
    if (daydreams.lastAt) parts.push(`Last thought ${ago(daydreams.lastAt)}.`);
    return parts.join(' ');
  });

  const engines = $derived([
    {
      name: 'jkai',
      href: '/jkai',
      does: 'Your assistant. Ask it, or give it something to do.',
      now: chatLine,
      links: [
        ['Models', '/admin/ai/models'],
        ['Prompts', '/jkai/prompts'],
        ['What it may read', '/jkai/settings/data-access'],
      ],
    },
    {
      name: 'Workflows',
      href: '/jkai/canvas',
      does: 'Jobs that run on a schedule, or when something happens.',
      now: workflows ? daySentence(workflows) : LOST,
      links: [
        ['Running now', '/admin/ops/live'],
        ['Repairs', '/jkai/develop/doctor'],
        ['Tools', '/admin/ai/tools'],
      ],
    },
    {
      name: 'Daydreams',
      href: '/jkai/daydreams',
      does: 'What the site worked out while nobody was using it.',
      now: dayLine,
      links: [
        ['Mail room', '/jkai/daydreams/mail'],
        ['Watches', '/jkai/daydreams/watches'],
        ['What came of it', '/jkai/daydreams/impact'],
      ],
    },
  ]);
</script>

<div class="sr-grid engines" data-kind="cols" style="--cols: 3">
  {#each engines as e (e.name)}
    <article>
      <h3><a href={e.href}>{e.name}<span class="go" aria-hidden="true">→</span></a></h3>
      <p class="does">{e.does}</p>
      <p class="now">{e.now}</p>
      <ul>
        {#each e.links as [label, href] (href)}<li><a {href}>{label}</a></li>{/each}
      </ul>
    </article>
  {/each}
</div>

<style>
  .engines {
    gap: var(--tile-gap);
  }
  article {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
    padding: calc(18px * var(--density)) calc(20px * var(--density)) calc(14px * var(--density));
    background: var(--card-fill, var(--surface-card));
    border: var(--border-w) solid var(--card-line, var(--card-border));
    border-radius: var(--radius-card);
    box-shadow: var(--card-shadow, none);
    transition: border-color var(--t-border) var(--ease-out);
  }
  article:has(h3 a:hover) {
    border-color: var(--accent);
  }
  h3 {
    margin: 0;
    font-family: var(--font-display);
    font-size: var(--fs-display-xs);
    font-weight: var(--font-display-weight);
    line-height: 1.15;
    letter-spacing: var(--tracking-display);
  }
  h3 a {
    display: flex;
    justify-content: space-between;
    color: var(--text-primary);
    text-decoration: none;
  }
  /* The whole panel opens the engine; the links under it sit above this. */
  h3 a::after {
    content: '';
    position: absolute;
    inset: 0;
  }
  h3 a:hover {
    color: var(--accent-text);
  }
  h3 a:focus-visible {
    outline: none;
  }
  article:has(h3 a:focus-visible) {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .go {
    color: var(--accent-text);
  }
  p {
    margin: 0;
    line-height: 1.5;
  }
  .does {
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
  }
  .now {
    flex: 1;
    color: var(--text-primary);
    font-weight: 600;
  }
  ul {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    gap: 0 20px;
    width: fit-content;
    margin: 8px 0 0;
    padding: 0;
    list-style: none;
  }
  li a {
    display: inline-block;
    padding: 6px 0;
    font-size: var(--fs-label);
    color: var(--text-secondary);
    text-decoration: underline;
    text-decoration-color: var(--line-strong);
    text-underline-offset: 4px;
  }
  li a:hover {
    color: var(--accent-text);
    text-decoration-color: currentColor;
  }
  li a:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  @media (max-width: 1000px) {
    .engines {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
