<script lang="ts">
  import Layout from '$lib/components/sr/Layout.svelte';
  // Surfaces — everywhere the app shows up, generated from app-manifest.json (which
  // scripts/sync-app-manifest.mjs writes from the app's Swift source). The drawn phone and
  // watch change with the place picked, and the list beside them is the manifest's own.
  import LeafHead from '../../components/LeafHead.svelte';
  import PageFoot from '../../components/PageFoot.svelte';
  import Band from '../../components/kit/Band.svelte';
  import Masthead from '../../components/kit/Masthead.svelte';
  import Split from '../../components/kit/Split.svelte';
  import Wall from '../../components/kit/Wall.svelte';
  import DeviceStage, { type Place } from '../../components/art/app/DeviceStage.svelte';
  import { APP, APP_COPY as C, TAB_COPY, MORE_COPY, WATCH_COPY, SURFACE_COPY, BACKGROUND_COPY } from '../../lib/app';
  import { app } from '../../lib/appState.svelte';
  import { words } from '../../lib/format';

  const eli = $derived(app.narrative === 'eli5');
  const t = (x: { plain: string; eng: string }) => (eli ? x.plain : x.eng);

  interface Row { name: string; what: string }
  const PLACES: Array<{ id: Place; label: string; rows: Row[]; note?: string }> = $derived([
    { id: 'phone', label: 'Inside the app', note: 'The tabs along the bottom of the app, and what each one is for.', rows: [
      ...APP.tabs.map((id) => ({ name: words(id), what: TAB_COPY[id] ?? '' })),
      ...APP.morePages.map((id) => ({ name: `More › ${words(id)}`, what: MORE_COPY[id] ?? '' })),
    ] },
    { id: 'lock', label: 'Lock Screen', note: SURFACE_COPY['live-activity'].plain,
      rows: APP.widgets.filter((w) => w.surface === 'live-activity').map((w) => ({ name: w.name, what: w.description ?? SURFACE_COPY['live-activity'].label })) },
    { id: 'home', label: 'Home Screen', note: SURFACE_COPY['home-screen'].plain,
      rows: APP.widgets.filter((w) => w.surface === 'home-screen').map((w) => ({ name: w.name, what: w.description ?? '' })) },
    { id: 'watch', label: 'Apple Watch', note: SURFACE_COPY['watch-face'].plain, rows: [
      ...APP.watchPages.map((id) => ({ name: `${words(id)} page`, what: WATCH_COPY[id] ?? '' })),
      ...APP.complications.map((c) => ({ name: `${c.name} complication`, what: c.description ?? '' })),
    ] },
    { id: 'siri', label: 'Siri and Shortcuts', note: `${APP.shortcuts} shortcuts with spoken phrases, also usable from the Action button.`,
      rows: APP.intents.map((i) => ({ name: i.title, what: '' })) },
    { id: 'background', label: 'In the background', note: 'Nothing on screen at all. The phone is in a pocket and the app still gets a turn.',
      rows: APP.backgroundModes.map((m) => ({ name: words(m), what: BACKGROUND_COPY[m] ? t(BACKGROUND_COPY[m]) : '' })) },
  ]);
  let place = $state<Place>('phone');
  const current = $derived(PLACES.find((p) => p.id === place)!);
  const total = $derived(PLACES.reduce((a, p) => a + p.rows.length, 0));

  // A drawn tile per game: a small pattern from its position, so each looks its own.
  const GAME_GROUND = ['orange', 'petrol', 'cream', 'olive', 'pale'];
</script>
<svelte:head><title>Surfaces — App — The Engine Room</title></svelte:head>
<Wall><Layout>
{#snippet head()}
<LeafHead part="app" title="Surfaces" line={C.surfaces.line.eng} lineEli5={C.surfaces.line.plain} />
{/snippet}
<Band ground="pale" label="Where it lives">
  <div class="stage-wrap">
    <div class="stage">
      <DeviceStage {place} onpick={(p) => (place = p)} tabs={APP.tabs.length}
        homeWidgets={APP.widgets.filter((w) => w.surface === 'home-screen').length}
        complications={APP.complications.length} intents={APP.intents.length}
        watchPages={APP.watchPages.length} backgroundModes={APP.backgroundModes.length} />
    </div>
    <div class="panel">
      <Masthead stack kicker={`Where it lives: ${total} things in ${PLACES.length} places`} lines={['Pick a place']} />
      <div class="er-chips" role="tablist" aria-label="Place">
        {#each PLACES as p (p.id)}<button class="er-btn quiet" role="tab" aria-selected={place === p.id} onclick={() => (place = p.id)}>{p.label}, {p.rows.length}</button>{/each}
      </div>
      <div class="detail" role="tabpanel" aria-live="polite">
        <h3 class="title">{current.label}</h3>
        {#if current.note}<p class="say">{current.note}</p>{/if}
        <ul class="er-list">{#each current.rows as r (r.name)}<li><b>{r.name}</b>{#if r.what}<p>{r.what}</p>{/if}</li>{/each}</ul>
      </div>
    </div>
  </div>
</Band>

<Band ground="ink" label="Family games" fade>
  <Masthead kicker="Also in the app, listed from its own catalogue" lines={[`${APP.games.length} games`, 'against the family']} strap="Quick head-to-heads the household can start from the Games tab. A game room lives on the site for as long as the game does, and everyone’s phone watches the same room." />
  <ul class="games sr-grid" data-kind="tiles">
    {#each APP.games as g, i (g.id)}
      <li data-ground={GAME_GROUND[(i * 2 + Math.floor(i / 5)) % GAME_GROUND.length]}>
        <svg viewBox="0 0 120 120" aria-hidden="true">
          {#if i % 5 === 0}<circle cx="60" cy="60" r="52" fill="var(--p-text)" /><circle cx="60" cy="60" r="22" fill="var(--p-mark)" />
          {:else if i % 5 === 1}<path d="M6 34H40V86H6ZM80 34H114V86H80Z" fill="var(--p-text)" /><path d="M43 24H77V96H43Z" fill="var(--p-mark)" />
          {:else if i % 5 === 2}<path d="M4 108L60 8L116 108Z" fill="var(--p-text)" /><circle cx="60" cy="78" r="16" fill="var(--p-mark)" />
          {:else if i % 5 === 3}<path d="M8 8H58V58H8ZM62 62H112V112H62Z" fill="var(--p-mark)" /><path d="M62 8H112V58H62ZM8 62H58V112H8Z" fill="var(--p-text)" />
          {:else}<path d="M10 10H110V110H10Z" fill="var(--p-text)" /><circle cx="36" cy="36" r="11" fill="var(--p-mark)" /><circle cx="60" cy="60" r="11" fill="var(--p-mark)" /><circle cx="84" cy="84" r="11" fill="var(--p-mark)" />{/if}
        </svg>
        <p class="er-name">{g.title}</p>
      </li>
    {/each}
  </ul>
</Band>

<PageFoot />
</Layout></Wall>

<style>
  .stage-wrap { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 40px clamp(32px, 5cqi, 80px); }
  .stage { flex: 1 1 400px; min-width: 0; max-width: 640px; position: sticky; top: calc(var(--topH, 0px) + 20px); }
  .panel { flex: 1.1 1 400px; min-width: 0; display: grid; gap: 28px; }
  .detail { --title: clamp(1.75rem, 3.4cqi, 3.25rem); display: grid; gap: 14px; }
  @container (max-width: 860px) { .stage { position: static; flex-basis: 100%; margin: 0 auto; } .panel { flex-basis: 100%; } }
  .games { list-style: none; margin: 0; padding: 0; --layout-tile-min: var(--layout-figure-min); gap: 12px; }
  .games li { padding: 20px; display: grid; gap: 22px; align-content: space-between; transition: transform 0.3s var(--er-ease); }
  .games li:hover { transform: rotate(-2deg); }
  .games svg { width: 90px; }
  .games p { margin: 0; }
</style>
