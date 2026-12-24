<script lang="ts">
  // One day of the log: its date set large, what the day came to, and what went
  // out. The date stays in view while the day goes past.
  import type { Snippet } from 'svelte';
  import { full, plural } from '$lib/now/maths';

  interface Props {
    /** `YYYY-MM-DD`, UTC. */
    day: string;
    today: string;
    count: number;
    /** What is counted: a release for the owner, a change for everybody else. */
    one: string;
    /** The rest of the day's line, if there is more to say. */
    churn?: { insertions: number; deletions: number } | null;
    children: Snippet;
  }
  let { day, today, count, one, churn = null, children }: Props = $props();

  const at = $derived(new Date(`${day}T12:00:00Z`));
  const part = (o: Intl.DateTimeFormatOptions) => at.toLocaleDateString('en-GB', { ...o, timeZone: 'UTC' });
  const ago = $derived(Math.round((Date.parse(`${today}T12:00:00Z`) - at.getTime()) / 86_400_000));
  const name = $derived(ago === 0 ? 'Today' : ago === 1 ? 'Yesterday' : part({ weekday: 'long' }));
</script>

<section class="day" aria-label={part({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}>
  <header>
    <h3><span class="num">{part({ day: 'numeric' })}</span> <span class="mon">{part({ month: 'short' })}{#if day.slice(0, 4) !== today.slice(0, 4)}<small> {day.slice(0, 4)}</small>{/if}</span></h3>
    <p><b>{name}</b><br />{full(count)} {plural(count, one)}{#if churn}<br /><span class="churn">+{full(churn.insertions)} −{full(churn.deletions)}</span>{/if}</p>
  </header>
  <div class="went">{@render children()}</div>
</section>

<style>
  /* The public record is one page of more than a thousand changes: a day that is out of sight is not laid out. */
  .day { content-visibility: auto; contain-intrinsic-size: auto 700px; display: flex; gap: clamp(20px, 3vw, 52px); padding-top: 18px; border-top: 4px solid var(--text-primary); }
  .day + :global(.day) { margin-top: clamp(36px, 4.4vw, 64px); }
  header { flex: none; width: clamp(130px, 13vw, 190px); align-self: flex-start; position: sticky; top: calc(var(--site-nav-height, 48px) + 16px); }
  h3 { display: flex; align-items: baseline; gap: 0.12em; margin: 0; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: clamp(3.25rem, 6vw, 5.25rem); line-height: 0.82; letter-spacing: var(--tracking-title); font-variant-numeric: tabular-nums; }
  .mon { font-size: max(0.4em, var(--fs-body)); letter-spacing: var(--tracking-heading); }
  small { font-size: var(--fs-label); letter-spacing: 0; }
  p { margin: 16px 0 0; font-size: var(--fs-label); line-height: 1.5; color: var(--text-secondary); font-variant-numeric: tabular-nums; }
  b { color: var(--text-primary); font-size: var(--fs-body-sm); }
  .went { flex: 1; min-width: 0; }
  @media (max-width: 760px) {
    .day { flex-direction: column; gap: 12px; }
    header { position: static; display: flex; width: auto; align-items: flex-end; gap: 18px; }
    p { margin: 0; line-height: 1.4; }
    .churn { white-space: nowrap; }
  }
</style>
