<script lang="ts">
  import Layout from '$lib/components/sr/Layout.svelte';
  // Native API — the app's doorway into the site. Every endpoint is listed from the route
  // ledger (lib/routes.ts) joined to the build-time route manifest, so the list is what the
  // deployed build serves, and a new native route without a ledger entry fails the drift
  // test. Pairing lifetimes come from $lib/server/native-auth through facts.
  //
  // Four bands: the door itself (paired phone or stranger), pairing step by step, the way
  // notifications come back, and the map of every endpoint by area.
  import LeafHead from '../../components/LeafHead.svelte';
  import PageFoot from '../../components/PageFoot.svelte';
  import Band from '../../components/kit/Band.svelte';
  import Masthead from '../../components/kit/Masthead.svelte';
  import Split from '../../components/kit/Split.svelte';
  import Wall from '../../components/kit/Wall.svelte';
  import Steps from '../../components/viz/Steps.svelte';
  import Stat from '../../components/viz/Stat.svelte';
  import Stats from '../../components/viz/Stats.svelte';
  import OnTheSite from '../../components/OnTheSite.svelte';
  import Doorway from '../../components/art/app/Doorway.svelte';
  import LockScreen from '../../components/art/app/LockScreen.svelte';
  import Pairing, { type PairStep } from '../../components/art/app/Pairing.svelte';
  import { APP_COPY as C, AREA_COPY, PAIRING_COPY, DOORWAY_COPY } from '../../lib/app';
  import { app } from '../../lib/appState.svelte';
  import { words } from '../../lib/format';

  let { data } = $props();
  const f = $derived(data.facts.app);
  const eli = $derived(app.narrative === 'eli5');
  const t = (x: { plain: string; eng: string }) => (eli ? x.plain : x.eng);

  let mode = $state<'paired' | 'stranger'>('paired');

  const STEPS = Object.keys(PAIRING_COPY) as PairStep[];
  let step = $state<PairStep>('code');
  const si = $derived(STEPS.indexOf(step));

  let privateMode = $state(false);

  // Every /api/native route the study shows, grouped by its first segment — including the
  // ones another page explains in depth (Daydream's, for instance).
  const native = $derived(data.facts.routes.filter((r) => r.path.startsWith('/api/native/')));
  const areaOf = (p: string) => p.split('/')[3];
  const areas = $derived(f.nativeAreas.filter((a) => native.some((r) => areaOf(r.path) === a.area)));
  let picked = $state<string | null>(null);
  const area = $derived(picked ?? areas[0]?.area ?? null);
  const areaRoutes = $derived(native.filter((r) => areaOf(r.path) === area));
</script>
<svelte:head><title>Native API — App — The Engine Room</title></svelte:head>
<Wall><Layout>
{#snippet head()}
<LeafHead part="app" title="Native API" line={C.api.line.eng} lineEli5={C.api.line.plain} />
{/snippet}
<!-- 1: the door -->
<Band ground="pale" label="One doorway">
  <Masthead kicker="The one way in" lines={['Who gets', 'through the door?']} strap="Every request from the phone arrives at the same door. Switch between a phone I’ve paired and anything else." />
  <div class="er-chips" role="group" aria-label="Who is knocking">
    <button class="er-btn quiet" aria-pressed={mode === 'paired'} onclick={() => (mode = 'paired')}>A paired phone</button>
    <button class="er-btn quiet" aria-pressed={mode === 'stranger'} onclick={() => (mode = 'stranger')}>Anything else</button>
  </div>
  <Doorway {mode} />
  <p class="say told" aria-live="polite">{t(mode === 'paired' ? DOORWAY_COPY.paired : DOORWAY_COPY.stranger)}</p>
</Band>

<!-- 2: pairing -->
<Band ground="petrol" label="Pairing a phone">
  <Split top>
    {#snippet intro()}
      <div class="stacked">
        <Masthead stack kicker="Getting in, step by step" lines={['Pairing', 'a phone']} />
        <Stats min={200}>
          <Stat value={f.pairCodeMinutes} unit="min" label="a pairing code lasts before it’s useless" lead />
          <Stat value={f.deviceTokenDays} unit="days" label="a paired phone’s key lasts, unless I switch it off sooner" lead />
        </Stats>
      </div>
    {/snippet}
    <Pairing {step} />
    <Steps items={STEPS.map((s) => ({ id: s, label: PAIRING_COPY[s].label }))} selected={step} onselect={(id) => (step = id as PairStep)} />
    <p class="say" aria-live="polite">{t(PAIRING_COPY[step])}</p>
    <div class="er-chips">
      <button class="er-btn quiet" disabled={si === 0} onclick={() => (step = STEPS[si - 1])}>Back</button>
      <button class="er-btn" disabled={si === STEPS.length - 1} onclick={() => (step = STEPS[si + 1])}>Next step</button>
    </div>
  </Split>
</Band>

<!-- 3: coming back -->
<Band ground="orange" label="Notifications" fade>
  <Split>
    {#snippet intro()}
      <div class="stacked">
        <Masthead stack kicker="Coming back" lines={['The site', 'writes back']} strap={t(C.api.push)} />
        <label class="toggle"><input type="checkbox" bind:checked={privateMode} /><span class="tg" aria-hidden="true"></span>Private notifications on this phone</label>
        <p class="say told-3" aria-live="polite">{privateMode ? t(DOORWAY_COPY.redacted) : (eli ? 'Family members only see the areas they’ve been given. A parent can look at the app as a child sees it, but can’t act as them.' : 'Member access is per area, checked on every native route. View-as is read-only.')}</p>
      </div>
    {/snippet}
    <LockScreen quiet={privateMode} />
  </Split>
</Band>

<!-- 4: every endpoint -->
<Band ground="ink" label="Every endpoint">
  <Masthead kicker="From the route list this build serves" lines={[`${native.length} doorways,`, `${areas.length} areas`]} strap="Each row is one area of the site the phone can reach, with a door for every endpoint in it. Pick one to see every endpoint, who may use it and what it’s for." />
  <div class="map">
    <ul class="areas">
      {#each areas as a (a.area)}
        <li>
          <button aria-pressed={area === a.area} onclick={() => (picked = a.area)}>
            <span class="a-name">{words(a.area)}</span><span class="a-doors" aria-hidden="true">{#each Array(a.endpoints) as _, i (i)}<i></i>{/each}</span><b>{a.endpoints}</b>
          </button>
        </li>
      {/each}
    </ul>
    <div class="list">
      {#if area}
        <h3 class="title">{words(area)}</h3>
        <p class="say">{AREA_COPY[area] ?? ''}</p>
        {#key area}<OnTheSite routes={areaRoutes} title="Its endpoints" compact />{/key}
      {/if}
    </div>
  </div>
</Band>

<PageFoot />
</Layout></Wall>

<style>
  .stacked { display: grid; gap: 32px; }
  .told { padding-top: 20px; min-height: 3em; }
  .told-3 { min-height: 4.5em; }
  .toggle { display: inline-flex; align-items: center; gap: 14px; min-height: 44px; cursor: pointer; font-size: var(--fs-body-lg); font-weight: 600; }
  .toggle input { position: absolute; opacity: 0; width: 1px; height: 1px; }
  .tg { flex: none; width: 72px; height: 36px; box-sizing: border-box; border: 4px solid var(--p-text); display: block; }
  .tg::before { content: ''; display: block; width: 28px; height: 28px; background: var(--p-text); transition: transform 0.3s var(--er-ease); }
  .toggle input:checked + .tg { background: var(--p-mark); }
  .toggle input:checked + .tg::before { transform: translateX(36px); }
  .toggle input:focus-visible + .tg { outline: 3px solid var(--p-text); outline-offset: 3px; }

  .map { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 40px clamp(32px, 5cqi, 80px); }
  .areas { flex: 1 1 400px; min-width: 0; list-style: none; margin: 0; padding: 0; border-bottom: 2px solid var(--p-line); }
  .areas button { width: 100%; min-height: 44px; display: grid; grid-template-columns: minmax(0, 8.5em) minmax(0, 1fr) auto; gap: 14px; align-items: center; padding: 7px 10px; border: 0; border-top: 2px solid var(--p-line); background: none; color: inherit; cursor: pointer; font: inherit; font-size: var(--fs-body); font-weight: 600; text-align: left; }
  .areas button:hover { background: var(--wash); }
  .areas button[aria-pressed='true'] { background: var(--p-text); color: var(--p-ground); }
  .a-name::first-letter { text-transform: uppercase; }
  .a-name { display: block; line-height: 1.2; }
  .a-doors { display: flex; flex-wrap: wrap; gap: 3px; }
  .a-doors i { width: 11px; height: 19px; background: var(--p-mark); }
  .areas b { font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-display-xs); letter-spacing: var(--tracking-title); }
  .list { --title: clamp(2rem, 4.2cqi, 4rem); flex: 1.25 1 420px; min-width: 0; display: grid; gap: 16px; position: sticky; top: calc(var(--topH, 0px) + 20px); }
  .list :global(.ots-head) { display: none; }
  @container (max-width: 860px) { .areas, .list { flex-basis: 100%; position: static; } }
</style>
