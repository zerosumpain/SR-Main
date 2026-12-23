<script lang="ts">
  // ReleaseTrack — "how far may it travel". The road from the workshop to the live site,
  // with a barrier where each release policy stops the parcel. Pick a policy and the parcel
  // drives as far as it is allowed, then waits at its barrier.
  //
  // The policies and their labels are the feature's own list (facts.build.releasePolicies);
  // the furthest stop each can reach is the one fact drawn here, keyed by the ReleasePolicy
  // type so a new policy fails the type check until it has a place on the road.
  import type { ReleasePolicy } from '$lib/constants/development';

  interface Props {
    policies: Array<{ id: string; label: string }>;
    selected: string;
    onselect: (id: string) => void;
    text: string;
  }
  let { policies, selected, onselect, text }: Props = $props();

  const STOPS = [
    { id: 'workshop', label: 'Its own copy', sub: 'built and tested' },
    { id: 'preview', label: 'A preview', sub: 'shown to me running' },
    { id: 'github', label: 'GitHub', sub: 'a pull request' },
    { id: 'live', label: 'The live site', sub: 'if CI merges it' },
  ];
  /** The furthest stop each policy may reach, and who lifts the barrier after it. */
  const REACH = {
    preview_only: { stop: 1, gate: 'Stops here. Nothing leaves the preview.' },
    pull_request: { stop: 2, gate: 'A draft. It waits for me to mark it ready.' },
    production: { stop: 3, gate: 'CI decides. Only low-risk changes from the builder merge themselves.' },
  } satisfies Record<ReleasePolicy, { stop: number; gate: string }>;

  const reach = $derived(REACH[selected as ReleasePolicy] ?? REACH.preview_only);
</script>

<div class="rt" class:open={reach.stop === STOPS.length - 1} style="--stop:{reach.stop};--n:{STOPS.length}">
  <div class="er-chips" role="group" aria-label="Release policy">
    {#each policies as p (p.id)}<button class="er-btn quiet" aria-pressed={selected === p.id} onclick={() => onselect(p.id)}>{p.label}</button>{/each}
  </div>

  <div class="road">
    <svg class="van" viewBox="0 0 170 110" aria-hidden="true">
      <path d="M0 0H108V24H140L170 58V92H0Z" fill="var(--c-orange)" /><path d="M118 34H136L154 56H118Z" fill="var(--c-ink)" /><path d="M24 24H78V66H24Z" fill="var(--c-paper)" />
      <circle cx="38" cy="92" r="18" fill="var(--c-cream)" /><circle cx="132" cy="92" r="18" fill="var(--c-cream)" /><circle cx="38" cy="92" r="7" fill="var(--c-ink)" /><circle cx="132" cy="92" r="7" fill="var(--c-ink)" />
    </svg>
    <svg class="bar" viewBox="0 0 60 150" aria-hidden="true"><path d="M0 20H16V150H0Z" fill="var(--c-cream)" /><g class="arm"><path d="M0 24H60V46H0Z" fill="var(--c-paper)" /><path d="M8 24H26L18 46H0ZM40 24H58L50 46H32Z" fill="var(--c-burnt)" /></g></svg>
    <ol>{#each STOPS as s, i (s.id)}<li class:beyond={i > reach.stop}><b>{s.label}</b><span>{s.sub}</span></li>{/each}</ol>
  </div>

  <p class="say"><b>{reach.gate}</b> {text}</p>
</div>

<style>
  .rt { display: grid; gap: 28px; }
  .road { position: relative; padding-top: 132px; }
  .van { position: absolute; top: 20px; width: 150px; left: calc((100% / var(--n)) * (var(--stop) + 0.5)); transform: translateX(-60%); transition: left 1.1s cubic-bezier(0.5, 0, 0.2, 1); }
  .bar { position: absolute; top: -14px; height: 132px; left: calc((100% / var(--n)) * (var(--stop) + 0.5) + 76px); transition: left 1.1s cubic-bezier(0.5, 0, 0.2, 1); overflow: visible; }
  .arm { transform-origin: 8px 35px; transition: transform 0.6s cubic-bezier(0.3, 1.4, 0.6, 1); }
  .open .arm { transform: rotate(-80deg); }
  ol { list-style: none; margin: 0 calc(-1 * var(--gutter)); padding: 26px var(--gutter); display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); background: var(--c-deep); color: var(--c-paper); }
  li { display: grid; gap: 4px; align-content: start; padding: 0 6px; text-align: center; font-size: var(--fs-body-sm); line-height: 1.3; transition: opacity 0.4s; }
  li b { font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: clamp(1.0625rem, 2.4cqi, 2.25rem); line-height: 1; letter-spacing: -0.035em; }
  .beyond { opacity: 0.72; }
  .rt .say { min-height: 3em; }
  @container (max-width: 640px) { .road { padding-top: 80px; } .van { width: 84px; top: 26px; } .bar { height: 80px; top: 0; left: calc((100% / var(--n)) * (var(--stop) + 0.5) + 36px); } }
</style>
