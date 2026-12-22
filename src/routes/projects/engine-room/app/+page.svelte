<script lang="ts">
  import Layout from '$lib/components/sr/Layout.svelte';
  // The App hub. The hero shows the whole idea in one drawing: devices, one door, the site.
  // The band under it counts what the app is made of, read from its own project files and the
  // site's route list, and lays out its targets as the pieces Apple ships.
  import PartHub from '../components/PartHub.svelte';
  import PageFoot from '../components/PageFoot.svelte';
  import Masthead from '../components/kit/Masthead.svelte';
  import Wall from '../components/kit/Wall.svelte';
  import Stat from '../components/viz/Stat.svelte';
  import Stats from '../components/viz/Stats.svelte';
  import Knock from '../components/art/app/Knock.svelte';
  import { APP } from '../lib/app';

  let { data } = $props();
  const areas = $derived(data.facts.app.nativeAreas);
  const endpoints = $derived(areas.reduce((a, x) => a + x.endpoints, 0));
  const phones = APP.targets.filter((t) => t.platform === 'iOS' && t.type === 'application').length;
  const watches = APP.targets.filter((t) => t.platform === 'watchOS' && t.type === 'application').length;

  // What each target is, in words a visitor would use. Keyed by platform and kind, so a new
  // target still gets a sensible line.
  const PLATFORM: Record<string, string> = { iOS: 'iPhone', watchOS: 'Apple Watch' };
  const kindOf = (t: (typeof APP.targets)[number]) =>
    t.type === 'application' ? `The ${PLATFORM[t.platform] ?? t.platform} app` : `${PLATFORM[t.platform] ?? t.platform} widgets and live updates`;
</script>
<svelte:head><title>App — The Engine Room</title></svelte:head>
<Wall><Layout>
<PartHub part="app" floor>
  {#snippet art()}<Knock {phones} {watches} />{/snippet}
  <Masthead kicker="What it’s made of, read from the app’s own source" lines={[`${APP.targets.length} pieces,`, 'one doorway']} />
  <Stats min={240}>
    <Stat value={endpoints} label="doorways on the site the app can knock on" lead />
    <Stat value={APP.tabs.length} label="tabs on the phone" lead />
    <Stat value={APP.widgets.length + APP.complications.length} label="widgets, Lock Screen and watch-face extras" lead />
    <Stat value={APP.intents.length} label="things you can ask Siri to do" lead />
  </Stats>
  <ol class="targets sr-grid" data-kind="tiles" data-fit>
    {#each APP.targets as t (t.id)}
      <li>
        <svg viewBox="0 0 120 170" aria-hidden="true">
          {#if t.platform === 'watchOS'}<path d="M34 8H86V162H34Z" fill="var(--c-burnt)" /><rect x="14" y="40" width="92" height="92" rx="22" fill="var(--c-cream)" />
          {:else}<rect x="16" y="4" width="88" height="162" rx="16" fill="var(--c-cream)" /><rect x="46" y="14" width="28" height="8" rx="4" fill="var(--c-ink)" />{/if}
          {#if t.type !== 'application'}<rect x={t.platform === 'watchOS' ? 38 : 30} y={t.platform === 'watchOS' ? 64 : 40} width={t.platform === 'watchOS' ? 44 : 60} height="44" fill="var(--c-orange)" />{:else}<path d="M36 62H84V76H36ZM36 86H70V100H36Z" fill="var(--c-ink)" />{/if}
        </svg>
        <p class="er-name as-is">{kindOf(t)}</p>
        <p class="sub">{t.type === 'application' ? 'An app' : 'An extension'}, {PLATFORM[t.platform] ?? t.platform}</p>
      </li>
    {/each}
  </ol>
</PartHub>
<PageFoot />
</Layout></Wall>

<style>
  .targets { list-style: none; margin: clamp(40px, 5vw, 72px) 0 0; padding: 0; --layout-tile-min: var(--layout-figure-min); gap: 32px 28px; }
  .targets li { display: grid; gap: 8px; align-content: start; }
  .targets svg { height: 170px; margin-bottom: 10px; }
  .targets p { margin: 0; }
</style>
