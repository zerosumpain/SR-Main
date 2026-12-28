<script lang="ts">
  /** Travel and bookings: the journeys, and what to book, most urgent first. The site never books anything. */
  import { dayLabel } from '$lib/trips/changes';
  import type { TransportSegment } from '$lib/trips/model';
  import type { ChecklistItem } from '$lib/trips/booking';

  let {
    checklist,
    transport,
    dates,
    base,
    busy,
    call,
    onAsk,
  }: {
    checklist: ChecklistItem[];
    transport: TransportSegment[];
    dates: string[];
    base: string;
    busy: boolean;
    call: (method: string, url: string, body?: unknown, done?: string) => Promise<unknown>;
    onAsk: (text: string) => void;
  } = $props();

  const URGENCY: Record<string, string> = { overdue: 'Overdue', now: 'Book now', soon: 'Soon', later: 'Later', done: 'Booked', unknown: 'Check' };
  const hhmm = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(Math.round(min) % 60).padStart(2, '0')}`;
  const toMin = (v: string): number | null => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(v.trim());
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  };
  type Item = { wishId: string | null; bookingId: string | null };
  const keyOf = (c: Item) => c.wishId ?? c.bookingId ?? '';
  const todo = $derived(checklist.filter((c) => c.status !== 'booked'));
  const done = $derived(checklist.filter((c) => c.status === 'booked'));

  // One open at a time; its fields are filled as it opens.
  let open = $state<string | null>(null);
  let f = $state({ reference: '', date: '', time: '' });
  function start(c: Item & { visitDate: string | null }) {
    f = { reference: '', date: c.visitDate ?? '', time: '' };
    open = keyOf(c);
  }
  async function save(c: Item) {
    await call('POST', `${base}/bookings`, { ...(c.bookingId ? { bookingId: c.bookingId } : { wishId: c.wishId }), status: 'booked', reference: f.reference || null, date: f.date || null, startMin: f.time ? toMin(f.time) : null }, 'Marked booked.');
    open = null;
  }
</script>

<div class="cols sr-grid" data-kind="split" data-ratio="lead">
  <section aria-labelledby="bk-h">
    <h3 id="bk-h">To book</h3>
    {#if !todo.length}
      <p class="dx-aside">{done.length ? 'Everything is booked.' : 'Nothing so far needs booking.'}</p>
    {:else}
      <ul class="list">
        {#each todo as c (keyOf(c))}
          <li class="card plain item" class:urgent={c.urgency === 'overdue' || c.urgency === 'now'}>
            <p class="when">{URGENCY[c.urgency]}{c.visitDate ? `, for ${dayLabel(c.visitDate)}` : ''}</p>
            <h4>{c.title}</h4>
            <p class="why">{c.why}</p>
            {#if open === keyOf(c)}
              <form onsubmit={(e) => { e.preventDefault(); void save(c); }}>
                <label>Reference <input class="text-input" bind:value={f.reference} /></label>
                <label>Day <select class="text-input" bind:value={f.date}><option value="">not sure</option>{#each dates as d (d)}<option value={d}>{dayLabel(d)}</option>{/each}</select></label>
                <label>Time <input class="text-input" type="time" bind:value={f.time} /></label>
                <button class="btn sm" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
                <button class="dx-link" type="button" onclick={() => (open = null)}>Cancel</button>
              </form>
            {:else}
              <p class="acts">
                {#if c.url}<a class="btn sm" href={c.url} target="_blank" rel="noopener noreferrer">Official site</a>{/if}
                <button class="btn sm" type="button" onclick={() => start(c)}>I’ve booked it</button>
              </p>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
    {#if done.length}
      <h3 class="second">Booked</h3>
      <ul class="done">{#each done as c (keyOf(c))}<li><strong>{c.title}</strong>{c.visitDate ? `, ${dayLabel(c.visitDate)}` : ''}</li>{/each}</ul>
    {/if}
  </section>

  <section aria-labelledby="tr-h">
    <h3 id="tr-h">Getting there and back</h3>
    {#if !transport.length}
      <p class="dx-aside">No journey yet. The first and last days are planned round it once you say.</p>
      <p><button class="btn sm" type="button" onclick={() => onAsk('We fly from … at … on …, and back at … on …')}>Add your flights or trains</button></p>
    {:else}
      <ul class="list">
        {#each transport as t (t.id)}
          <li class="card plain item">
            <p class="when">{t.direction === 'outbound' ? 'Out' : t.direction === 'return' ? 'Back' : 'Between'}, {dayLabel(t.departDate)}</p>
            <h4>{t.from.name} to {t.to.name}</h4>
            <p class="why">{hhmm(t.departMin)} to {hhmm(t.arriveMin)}{t.arriveDate !== t.departDate ? ` on ${dayLabel(t.arriveDate)}` : ''}, {t.kind}{t.number ? ` ${t.number}` : ''}{t.carrier ? ` (${t.carrier})` : ''}{t.delayMin ? `, ${t.delayMin} min late` : ''}{t.confidence === 'estimated' ? '. Times are an estimate' : ''}</p>
            {#if t.sources.length}<p class="why">{#each t.sources as src, si (src.url)}{si ? ', ' : 'From '}<a href={src.url} target="_blank" rel="noopener noreferrer">{src.title ?? 'source'}</a>{/each}</p>{/if}
            <p class="acts"><button class="dx-link danger" type="button" disabled={busy} onclick={() => call('DELETE', `${base}/transport/${t.id}`, undefined, 'Journey removed.')}>Remove</button></p>
          </li>
        {/each}
      </ul>
    {/if}
  </section>
</div>

<style>
  .cols {
    gap: 28px;
    align-items: start;
  }
  h3 {
    margin: 0 0 10px;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-xs);
    line-height: 1.2;
    letter-spacing: var(--tracking-display);
  }
  .second {
    margin-top: 26px;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .list {
    display: grid;
    gap: 10px;
  }
  .item {
    padding: 14px 16px;
  }
  .urgent {
    border-left: 4px solid var(--accent);
  }
  .when {
    margin: 0;
    font-size: var(--fs-label);
    color: var(--text-secondary);
  }
  h4 {
    margin: 2px 0 4px;
    font-size: var(--fs-body);
    line-height: 1.3;
  }
  .why {
    margin: 0;
    font-size: var(--fs-body-sm);
    line-height: 1.5;
    color: var(--text-secondary);
  }
  .acts,
  form {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 8px 12px;
    margin: 10px 0 0;
  }
  form label {
    display: grid;
    gap: 3px;
    font-size: var(--fs-label);
  }
  form :global(.text-input) {
    width: auto;
  }
  .done li {
    padding: 7px 0;
    border-top: 1px solid var(--line-hair);
    font-size: var(--fs-body-sm);
  }
</style>
