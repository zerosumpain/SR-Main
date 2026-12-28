<script lang="ts">
  /**
   * The family diary as jkai read it: what each entry does to the forecast, whose
   * day it changes, why, and what he had said that settled it. What it was not
   * sure of comes first and is not used until he says. His word on an entry
   * stands and is remembered.
   */
  import { enhance } from '$app/forms';
  import { EFFECTS, EFFECT_LABEL, type Occurrence, type ReadItem } from '$lib/home/presence/diary';
  import { dayLabel, hhmm } from './format';

  let { items, names, today }: { items: ReadItem[]; names: Record<string, string>; today: string } = $props();

  const groups = $derived([
    { id: 'ask', title: 'Not used until you say', open: true, list: items.filter((i) => !i.reading?.sure) },
    { id: 'used', title: 'Used in the forecast', open: true, list: items.filter((i) => i.reading?.sure && i.reading.effect !== 'ignore') },
    { id: 'out', title: 'Left out', open: false, list: items.filter((i) => i.reading?.sure && i.reading.effect === 'ignore') },
  ].filter((g) => g.list.length));
  const BY = { john: 'You', filter: 'Your calendar filter', jkai: 'jkai', rule: 'By its name, not read yet' };
  const day = (d: string) => dayLabel(`${d}T12:00:00Z`);
  const when = (o: Occurrence) => `${day(o.from)}${o.to !== o.from ? ` to ${day(o.to)}` : ''}${o.start == null ? '' : `, ${hhmm(o.start)}${o.end == null || o.end === o.start ? '' : ` to ${hhmm(o.end)}`}`}`;
  /** What is still to come, or for one gone by, when it was. */
  const next = (i: ReadItem) => { const on = i.on.filter((o) => o.to >= today); return on.length ? on : i.on; };
  const whoOf = (i: ReadItem) => (i.reading?.who ?? []).map((w) => names[w] ?? w).join(', ');
  let saving = $state<string | null>(null);
</script>

{#each groups as g (g.id)}
  <details open={g.open}>
    <summary>{g.title} <span>{g.list.length}</span></summary>
    <ul>
      {#each g.list as i (i.key)}
        {@const on = next(i)}
        <li>
          <div class="what">
            <strong>{i.title}</strong>
            <small>{when(on[0])}{on.length > 1 ? `, and ${on.length - 1} more` : ''} · {i.calendar}{i.on.some((o) => o.to >= today) ? '' : ' · gone by, but the habits are counted over it'}</small>
          </div>
          <div class="read">
            {#if i.reading}
              <b>{EFFECT_LABEL[i.reading.effect]}{whoOf(i) ? `: ${whoOf(i)}` : ''}{i.reading.sure ? '' : '?'}</b>
              <span>{i.reading.why}</span>
              {#if i.reading.because}<span class="fact">Going by: “{i.reading.because}”</span>{/if}
              <small>{BY[i.reading.by]}</small>
            {:else}<b>Not read yet</b><small>jkai reads new entries every hour</small>{/if}
          </div>
          <details class="alter">
            <summary>{i.reading?.sure ? 'Change' : 'Say what it is'}</summary>
            <form method="POST" action="?/diary" use:enhance={() => { saving = i.key; return async ({ update }) => { await update({ reset: false }); saving = null; }; }}>
              <input type="hidden" name="key" value={i.key} />
              <label>It means
                <select class="nm-text-input" name="effect" value={i.reading?.effect ?? 'ignore'}>{#each EFFECTS as e (e)}<option value={e}>{EFFECT_LABEL[e]}</option>{/each}</select>
              </label>
              <fieldset>
                <legend>For</legend>
                {#each Object.entries(names) as [s, n] (s)}<label><input type="checkbox" name="who" value={s} checked={i.reading?.who.includes(s)} /> {n}</label>{/each}
              </fieldset>
              <button class="nm-save-btn" type="submit" disabled={saving === i.key}>{saving === i.key ? 'Saving…' : 'Save'}</button>
            </form>
          </details>
        </li>
      {/each}
    </ul>
  </details>
{:else}
  <p class="none">Nothing in the diary for the next two months.</p>
{/each}

<style>
  summary {
    cursor: pointer;
    padding: 10px 0;
    font: 600 var(--fs-label) var(--font-mono);
    text-transform: uppercase;
    letter-spacing: 0.08em;
  }
  summary span {
    color: var(--text-muted);
  }
  summary:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  ul {
    list-style: none;
    margin: 0 0 10px;
    padding: 0;
    border-top: 1px solid var(--line-strong);
  }
  li {
    display: grid;
    grid-template-columns: minmax(0, 2fr) minmax(0, 3fr) minmax(110px, 1.4fr);
    gap: 4px 24px;
    padding: 10px 0;
    border-bottom: 1px solid var(--line);
    font-size: var(--fs-body-sm);
  }
  @media (max-width: 760px) {
    li {
      grid-template-columns: minmax(0, 1fr);
    }
  }
  .what strong {
    overflow-wrap: anywhere;
  }
  .read span,
  .read b {
    display: block;
  }
  .fact {
    color: var(--text-muted);
  }
  small {
    display: block;
    font: var(--fs-label-xs) var(--font-mono);
    color: var(--text-muted);
  }
  .alter summary {
    padding: 0;
    min-height: 28px;
    font: 600 var(--fs-body-sm) var(--font-body);
    text-transform: none;
    letter-spacing: 0;
    color: var(--accent-text);
  }
  form {
    display: grid;
    gap: 8px;
    padding: 8px 0;
  }
  form label {
    font: var(--fs-label) var(--font-mono);
  }
  fieldset {
    margin: 0;
    padding: 0;
    border: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 4px 14px;
  }
  legend {
    font: var(--fs-label) var(--font-mono);
    color: var(--text-muted);
  }
  .nm-save-btn {
    justify-self: start;
  }
  .none {
    margin: 0;
    font-size: var(--fs-body-sm);
    color: var(--text-muted);
  }
</style>
