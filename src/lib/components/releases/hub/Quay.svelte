<script lang="ts">
  // The cover's drawing: four bays between a yes and live, and one container in
  // them for every piece of work, painted by where it came from. The drawing is
  // the count, and each container goes to its line below.
  import { BAYS, ORIGIN, type Origin, type Work } from '$lib/releases/desk';

  let { work }: { work: Work[] } = $props();

  const live = $derived(work.filter((w) => w.group !== 'quiet'));
  const bays = $derived(BAYS.map((b) => ({ ...b, work: live.filter((w) => w.bay === b.id) })));
  const kinds = $derived((Object.keys(ORIGIN) as Origin[]).filter((o) => live.some((w) => w.origin === o)));
  // A pull request is known by its number; anything else only by its name.
  const name = (w: Work) => (w.pull ? w.repo : w.title);
</script>

<div class="quay">
  <ol class="bays">
    {#each bays as b (b.id)}
      <li class="bay" class:lit={b.id === 'yours'}>
        <h2>{b.label} <span>{b.work.length}</span></h2>
        <div class="slot">
          {#each b.work as w (w.key)}
            <a class="box" href="#{w.key}" data-paint={ORIGIN[w.origin].paint} aria-label="{w.title}: {w.step}"><span>{name(w)}</span>{#if w.pull}<b>#{w.pull.number}</b>{/if}</a>
          {/each}
        </div>
      </li>
    {/each}
  </ol>
  {#if kinds.length}
    <ul class="key">{#each kinds as k (k)}<li><i data-paint={ORIGIN[k].paint} aria-hidden="true"></i>{ORIGIN[k].means}</li>{/each}</ul>
  {/if}
</div>

<style>
  .quay { margin-top: clamp(20px, 2.6vw, 38px); }
  ol, ul { margin: 0; padding: 0; list-style: none; }
  .bays { display: flex; align-items: stretch; gap: clamp(10px, 1.2vw, 20px); }
  .bay { flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; }
  /* His bay is the wide one: it is what the page is for. */
  .lit { flex-grow: 2.1; }
  h2 { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin: 0 0 14px; padding-top: 10px; border-top: 4px solid var(--p-text); font-family: var(--font-body); font-size: var(--fs-body); font-weight: 700; line-height: 1.2; letter-spacing: 0; text-transform: none; }
  h2 span { font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-num-md); line-height: 0.9; font-variant-numeric: tabular-nums; }
  .slot { flex: 1; display: flex; flex-wrap: wrap-reverse; align-content: flex-start; gap: 4px; min-height: 112px; border-bottom: 6px solid var(--p-text); }
  .box, .key i {
    background-color: var(--paint);
    background-image: repeating-linear-gradient(90deg, transparent 0 7px, color-mix(in srgb, var(--c-ink) 13%, transparent) 7px 8px);
  }
  .box { --on: var(--c-ink); flex: 1 1 158px; display: flex; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; min-height: 50px; padding: 0 12px; border: 3px solid color-mix(in srgb, var(--c-ink) 24%, var(--paint)); color: var(--on); font-size: var(--fs-label); font-weight: 700; text-decoration: none; }
  .box span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .box b { flex: none; font-family: var(--font-mono); font-size: var(--fs-label-xs); }
  .box:hover span { text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 3px; }
  .box:focus-visible { outline: 3px solid var(--p-text); outline-offset: 2px; }
  [data-paint='orange'] { --paint: var(--c-orange); }
  [data-paint='pale'] { --paint: var(--c-pale); }
  [data-paint='paper'] { --paint: var(--c-paper); }
  [data-paint='ink'] { --paint: var(--c-ink); --on: var(--c-paper); }
  [data-paint='rust'] { --paint: var(--c-rust); --on: var(--c-paper); }
  .key { display: flex; flex-wrap: wrap; gap: 8px 26px; margin-top: 16px; font-size: var(--fs-body-sm); }
  .key li { display: inline-flex; align-items: center; gap: 9px; }
  .key i { width: 22px; height: 12px; }
  @media (max-width: 860px) {
    .bays { flex-direction: column; gap: 16px; }
    .slot { min-height: 0; padding-bottom: 5px; border-bottom-width: 4px; }
    .slot:empty { padding-bottom: 0; }
    h2 { margin-bottom: 10px; padding-top: 0; border-top: 0; }
    .box { flex-basis: 40%; }
  }
</style>
