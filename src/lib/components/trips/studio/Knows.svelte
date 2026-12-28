<script lang="ts">
  /**
   * What it knows: the one place for it (28 Dec 2026). It used to be said
   * three times on the page, as chips, as a profile and as a drawer. Now it is
   * a plain list in four parts: what it assumed (to check, first), the trip,
   * what you like and what you need. Each line says where it came from, and
   * opens under itself, once: the note behind it, and the way to change it.
   */
  import { tick } from 'svelte';
  import type { BriefItem, BriefPatch, TripBrief } from '$lib/trips/decisions';
  import { briefChip } from '$lib/trips/decisions-view';
  import type { DecisionDesk } from '$lib/trips/decisions-desk.svelte';
  import type { Stay, TravelMode } from '$lib/trips/model';

  type Traveller = { name: string; age: number | null; personId: string | null };

  let {
    brief,
    trip,
    stays,
    travellers,
    family = [],
    desk,
    history = [],
    gatheredAt = null,
    busy = false,
    onGather,
  }: {
    brief: TripBrief;
    trip: { startDate: string; endDate: string; destination: string; pace: 'relaxed' | 'normal' | 'packed'; modes: TravelMode[] };
    stays: Stay[];
    travellers: Traveller[];
    /** The family roster's names, for adding someone with a tap. */
    family?: Array<{ id: string; name: string }>;
    desk: DecisionDesk;
    /** Trips and places from before, as their notes tell it. */
    history?: string[];
    gatheredAt?: string | null;
    busy?: boolean;
    /** Look in the notes again. */
    onGather: () => void;
  } = $props();

  const MODES: Array<{ m: TravelMode; label: string }> = [
    { m: 'walk', label: 'Walking' },
    { m: 'transit', label: 'Public transport' },
    { m: 'taxi', label: 'Taxi' },
    { m: 'drive', label: 'Driving' },
    { m: 'cycle', label: 'Cycling' },
  ];
  const PACES = [
    { v: 'relaxed', label: 'Relaxed', line: '9:30 to 18:30, room to wander' },
    { v: 'normal', label: 'Normal', line: '9:00 to 19:00' },
    { v: 'packed', label: 'Packed', line: '8:00 to 21:00, with dinner out' },
  ] as const;

  // The open chip, by key; its editor's working copy is filled when it opens (never in an effect).
  let openKey = $state<string | null>(null);
  let f = $state({
    startDate: '',
    endDate: '',
    destination: '',
    pace: 'normal' as 'relaxed' | 'normal' | 'packed',
    modes: [] as TravelMode[],
    people: [] as Traveller[],
    stayName: '',
    stayPlace: '',
    stayFrom: '',
    stayTo: '',
  });
  const open = $derived(brief.items.find((i) => i.key === openKey) ?? null);
  const view = $derived(open ? briefChip(open) : null);
  let panel = $state<HTMLElement | null>(null);

  function show(item: BriefItem, edit = false) {
    if (openKey === item.key && !edit) {
      close(item.key);
      return;
    }
    const stay = item.kind === 'stay' ? stays.find((s) => `stay:${s.id}` === item.key) : undefined;
    f = {
      startDate: trip.startDate,
      endDate: trip.endDate,
      destination: trip.destination,
      pace: trip.pace,
      modes: [...trip.modes],
      people: travellers.map((t) => ({ ...t })),
      stayName: stay?.name ?? '',
      stayPlace: stay?.address ?? stay?.name ?? '',
      stayFrom: stay?.fromDate ?? trip.startDate,
      stayTo: stay?.toDate ?? trip.endDate,
    };
    openKey = item.key;
    void tick().then(() => (panel?.querySelector('input, select, button.dx-btn') as HTMLElement | null)?.focus());
  }
  function close(key = openKey) {
    openKey = null;
    if (key) void tick().then(() => document.getElementById(`bc-${cssId(key)}`)?.focus());
  }
  const cssId = (k: string) => k.replace(/[^a-z0-9-]/gi, '-');

  function patchFor(item: BriefItem): BriefPatch | null {
    switch (view?.editor) {
      case 'dates':
        return f.startDate && f.endDate && f.endDate >= f.startDate ? { field: 'dates', startDate: f.startDate, endDate: f.endDate } : null;
      case 'destination':
        return f.destination.trim() ? { field: 'destination', destination: f.destination.trim() } : null;
      case 'pace':
        return { field: 'pace', pace: f.pace };
      case 'modes':
        return { field: 'modes', modes: f.modes.includes('walk') ? f.modes : ['walk', ...f.modes] };
      case 'travellers': {
        const people = f.people.filter((p) => p.name.trim()).map((p) => ({ name: p.name.trim(), age: p.age ?? null, personId: p.personId ?? null }));
        return people.length ? { field: 'travellers', travellers: people } : null;
      }
      case 'stay': {
        const id = item.key.startsWith('stay:') ? item.key.slice(5) : null;
        return f.stayName.trim() && f.stayFrom && f.stayTo ? { field: 'stay', id, name: f.stayName.trim(), placeQuery: f.stayPlace.trim() || f.stayName.trim(), fromDate: f.stayFrom, toDate: f.stayTo } : null;
      }
      default:
        return null;
    }
  }
  let invalid = $state<string | null>(null);
  async function save(item: BriefItem) {
    const patch = patchFor(item);
    if (!patch) {
      invalid = view?.editor === 'dates' ? 'The last day must be on or after the first.' : 'Fill that in first.';
      return;
    }
    invalid = null;
    if (await desk.patchBrief(patch, `Changed: ${item.label}`)) close(item.key);
  }
  async function confirm(item: BriefItem) {
    if (await desk.patchBrief({ field: 'confirm', key: item.key }, `Confirmed: ${item.label}`)) close(item.key);
  }
  async function remove(item: BriefItem) {
    if (await desk.patchBrief({ field: 'remove', key: item.key }, `Taken off the brief: ${item.label}`)) close(item.key);
  }
  function toggleMode(m: TravelMode) {
    if (m === 'walk') return;
    f.modes = f.modes.includes(m) ? f.modes.filter((x) => x !== m) : [...f.modes, m];
  }
  function addPerson(p: Traveller = { name: '', age: null, personId: null }) {
    f.people = [...f.people, p];
    if (!p.name) void tick().then(() => (panel?.querySelector(`#bt-name-${f.people.length - 1}`) as HTMLInputElement | null)?.focus());
  }
  const GROUPS = $derived([
    { key: 'check', title: 'Assumed, please check', line: 'Nobody said so. The planner had to pick something.', items: brief.items.filter((i) => i.origin === 'assumed') },
    { key: 'trip', title: 'The trip', line: null, items: brief.items.filter((i) => i.origin !== 'assumed' && i.kind !== 'preference' && i.kind !== 'constraint') },
    { key: 'like', title: 'You like', line: null, items: brief.items.filter((i) => i.origin !== 'assumed' && i.kind === 'preference') },
    { key: 'need', title: 'You need', line: null, items: brief.items.filter((i) => i.origin !== 'assumed' && i.kind === 'constraint') },
  ].filter((g) => g.items.length));
  const unlisted = $derived(family.filter((m) => !f.people.some((p) => p.personId === m.id || p.name.trim().toLowerCase() === m.name.toLowerCase())));
</script>

{#snippet detail()}
  {#if open && view}
    <div id="bc-panel" class="k-open" bind:this={panel}>
      {#if open.detail}<p class="k-detail">{open.detail}</p>{/if}
      {#if open.note}<p class="dx-aside">{open.note}{#if open.ref && /^https?:/.test(open.ref)}{' · '}<a href={open.ref} target="_blank" rel="noopener noreferrer">see it</a>{/if}</p>{/if}

      {#if view.editor}
        <form class="bc-form" onsubmit={(e) => { e.preventDefault(); void save(open); }}>
          {#if view.editor === 'dates'}
            <label>First day <input class="text-input bc-field" type="date" bind:value={f.startDate} required /></label>
            <label>Last day <input class="text-input bc-field" type="date" bind:value={f.endDate} min={f.startDate} required /></label>
          {:else if view.editor === 'destination'}
            <label class="wide">Where <input class="text-input bc-field" bind:value={f.destination} required placeholder="Rome, Italy" /></label>
          {:else if view.editor === 'pace'}
            <fieldset class="bc-set">
              <legend>Pace</legend>
              {#each PACES as pc (pc.v)}
                <label class="bc-radio"><input type="radio" name="bc-pace" value={pc.v} bind:group={f.pace} /> <strong>{pc.label}</strong> <span class="dx-aside">{pc.line}</span></label>
              {/each}
            </fieldset>
          {:else if view.editor === 'modes'}
            <fieldset class="bc-set">
              <legend>Getting about</legend>
              {#each MODES as md (md.m)}
                <label class="bc-radio"><input type="checkbox" checked={md.m === 'walk' || f.modes.includes(md.m)} disabled={md.m === 'walk'} onchange={() => toggleMode(md.m)} /> {md.label}</label>
              {/each}
            </fieldset>
          {:else if view.editor === 'travellers'}
            <fieldset class="bc-set">
              <legend>Who is going</legend>
              {#each f.people as p, pi (pi)}
                <div class="bc-person">
                  <label>Name <input id="bt-name-{pi}" class="text-input bc-field" bind:value={p.name} /></label>
                  <label>Age <input class="text-input bc-field age" type="number" min="0" max="120" inputmode="numeric" value={p.age ?? ''} oninput={(e) => (p.age = e.currentTarget.value === '' ? null : Number(e.currentTarget.value))} /></label>
                  <button class="dx-link danger" type="button" onclick={() => (f.people = f.people.filter((_, i) => i !== pi))} aria-label="Remove {p.name || 'this traveller'}">Remove</button>
                </div>
              {/each}
              <div class="bc-add">
                <button class="dx-pen" type="button" onclick={() => addPerson()}>+ Someone else</button>
                {#each unlisted as m (m.id)}<button class="dx-pen" type="button" onclick={() => addPerson({ name: m.name, age: null, personId: m.id })}>+ {m.name}</button>{/each}
              </div>
            </fieldset>
          {:else if view.editor === 'stay'}
            <label>Name <input class="text-input bc-field" bind:value={f.stayName} required placeholder="The flat" /></label>
            <label class="wide">Address or area <input class="text-input bc-field" bind:value={f.stayPlace} placeholder="Via del Governo Vecchio 69, Rome" /></label>
            <label>First night <input class="text-input bc-field" type="date" bind:value={f.stayFrom} required /></label>
            <label>Leave on <input class="text-input bc-field" type="date" bind:value={f.stayTo} min={f.stayFrom} required /></label>
          {/if}
          <div class="bc-go">
            <button class="dx-btn small" type="submit" disabled={!!desk.busy}>{desk.busy === 'brief' ? 'Saving…' : 'Save'}</button>
            {#if view.canConfirm}<button class="dx-btn small ghost" type="button" disabled={!!desk.busy} onclick={() => confirm(open)}>It’s right as it is</button>{/if}
            <button class="dx-link" type="button" onclick={() => close()}>Cancel</button>
          </div>
          {#if invalid}<p class="dx-err" role="alert">{invalid}</p>{/if}
        </form>
      {:else}
        <div class="bc-go">
          {#if view.canConfirm}<button class="dx-btn small" type="button" disabled={!!desk.busy} onclick={() => confirm(open)}>Right</button>{/if}
          <button class="dx-btn small ghost" type="button" onclick={() => desk.tell(`About “${open.label}”: `)}>Change it with the planner</button>
          {#if view.canRemove}<button class="dx-link danger" type="button" disabled={!!desk.busy} onclick={() => remove(open)}>Take it off</button>{/if}
        </div>
      {/if}
      {#if desk.problem?.where === 'brief'}<p class="dx-err" role="alert">{desk.problem.text}</p>{/if}
    </div>
  {/if}
{/snippet}

<div class="k-groups">
  {#each GROUPS as g (g.key)}
    <section class="card plain k-group" class:check={g.key === 'check'} aria-labelledby="k-{g.key}">
      <h3 id="k-{g.key}">{g.title}</h3>
      {#if g.line}<p class="dx-aside">{g.line}</p>{/if}
      <ul>
        {#each g.items as item (item.key)}
          {@const v = briefChip(item)}
          <li class:on={openKey === item.key}>
            <div class="k-row">
              <span class="k-label">{item.label}</span>
              {#if v.assumed}
                <button class="dx-link" type="button" disabled={!!desk.busy} onclick={() => confirm(item)} aria-label="Right: {item.label}">Right</button>
              {:else}<span class="k-from">{v.originLabel}</span>{/if}
              <button id="bc-{cssId(item.key)}" class="dx-link" type="button" aria-expanded={openKey === item.key} aria-controls="bc-panel" aria-label="Change: {item.label}" onclick={() => show(item)}>{openKey === item.key ? 'Close' : 'Change'}</button>
            </div>
            {#if openKey === item.key}{@render detail()}{/if}
          </li>
        {/each}
      </ul>
      {#if g.key === 'trip' && brief.missing.length}<p class="dx-aside k-missing">Still to find out: {brief.missing.join('; ')}.</p>{/if}
    </section>
  {/each}
  {#if history.length}
    <section class="card plain k-group" aria-labelledby="k-before">
      <h3 id="k-before">From before</h3>
      <ul>{#each history as h, hi (hi)}<li><div class="k-row"><span class="k-label">{h}</span></div></li>{/each}</ul>
    </section>
  {/if}
</div>
<p class="k-foot">
  <button class="btn sm" type="button" disabled={busy} onclick={onGather}>{busy ? 'Looking…' : 'Look in my notes again'}</button>
  {#if gatheredAt}<span class="dx-note">Last looked {new Date(gatheredAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span>{/if}
</p>

<style>
  .k-groups {
    columns: 2;
    column-gap: var(--tile-gap);
  }
  .k-group {
    break-inside: avoid;
    margin-bottom: var(--tile-gap);
    padding: 16px 18px;
    min-width: 0;
  }
  /* What it guessed is the part that wants you: a dotted edge, as an open day has. */
  .k-group.check {
    border: 2px dashed var(--accent);
  }
  h3 {
    margin: 0 0 6px;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-xs);
    line-height: 1.2;
    letter-spacing: var(--tracking-display);
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    border-top: 1px solid var(--line-hair);
  }
  li:first-child {
    border-top: 0;
  }
  .k-row {
    display: flex;
    align-items: baseline;
    gap: 14px;
    padding: 9px 0;
  }
  .k-label {
    flex: 1;
    min-width: 0;
    font-size: var(--fs-body-sm);
    line-height: 1.4;
  }
  .k-from {
    flex: none;
    font-size: var(--fs-label-xs);
    color: var(--text-muted);
  }
  .k-row button {
    flex: none;
  }
  .k-open {
    margin: 0 0 12px;
    padding: 12px 14px;
    background: var(--bg-section);
    border-radius: var(--radius-control);
  }
  .k-detail {
    margin: 0 0 6px;
    font-size: var(--fs-body-sm);
    line-height: 1.5;
  }
  .k-missing {
    margin-top: 8px;
    font-size: var(--fs-label);
  }
  .k-foot {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 8px 14px;
    margin: 16px 0 0;
  }
  .bc-form {
    display: flex;
    flex-wrap: wrap;
    gap: 10px 16px;
    margin-top: 10px;
  }
  .bc-form label {
    display: flex;
    flex-direction: column;
    gap: 6px;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: var(--tracking-label);
    text-transform: uppercase;
    color: var(--text-muted);
    min-width: 0;
  }
  .bc-form label.wide {
    flex: 1 1 260px;
  }
  .bc-field {
    flex: 0 1 auto;
    text-transform: none;
    letter-spacing: 0;
    max-width: 100%;
  }
  .bc-field.age {
    width: 5em;
  }
  .bc-set {
    flex: 1 1 100%;
    margin: 0;
    padding: 0;
    border: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .bc-set legend {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: var(--tracking-label);
    text-transform: uppercase;
    color: var(--text-muted);
    margin-bottom: 4px;
  }
  .bc-form .bc-radio {
    flex-direction: row;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 6px;
    font-family: var(--font-body);
    font-size: var(--fs-body-sm);
    letter-spacing: 0;
    text-transform: none;
    color: var(--text-primary);
  }
  .bc-radio .dx-aside {
    font-size: var(--fs-label);
  }
  .bc-person {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 8px 14px;
  }
  .bc-add {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .bc-go {
    flex: 1 1 100%;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 14px;
    margin-top: 6px;
  }
  @media (max-width: 1240px) {
    .k-groups {
      columns: 1;
    }
  }
</style>
