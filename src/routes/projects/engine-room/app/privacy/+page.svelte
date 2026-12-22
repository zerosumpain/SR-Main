<script lang="ts">
  import Layout from '$lib/components/sr/Layout.svelte';
  // Permissions — what the app asks the phone for, generated from the Info.plist usage keys
  // and the entitlements file via app-manifest.json. Keys only, never the wording or values.
  // The hero lets a visitor answer each prompt as the phone would show it; below, every
  // permission and every Apple-granted capability as a card with its purpose.
  import LeafHead from '../../components/LeafHead.svelte';
  import PageFoot from '../../components/PageFoot.svelte';
  import Band from '../../components/kit/Band.svelte';
  import Masthead from '../../components/kit/Masthead.svelte';
  import Split from '../../components/kit/Split.svelte';
  import Wall from '../../components/kit/Wall.svelte';
  import Stat from '../../components/viz/Stat.svelte';
  import PermIcon from '../../components/art/app/PermIcon.svelte';
  import PermissionPrompt from '../../components/art/app/PermissionPrompt.svelte';
  import { APP, APP_COPY as C, PERMISSION_COPY, ENTITLEMENT_COPY } from '../../lib/app';
  import { app } from '../../lib/appState.svelte';

  const words = (k: string) => k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/-/g, ' ').replace(/\bapple\b/, 'Apple').replace(/healthkit/i, 'HealthKit');
  const eli = $derived(app.narrative === 'eli5');

  // Group the usage keys by what they touch, so related asks sit together.
  const groupOf = (k: string) =>
    /health/i.test(k) ? 'Health' : /location|motion/i.test(k) ? 'Where and how I move' : /camera|microphone|speech/i.test(k) ? 'Seeing and hearing' : 'Everything else';
  // How iOS itself names each thing in the prompt. Unknown keys fall back to their words.
  const ASKS_FOR: Record<string, string> = {
    HealthShare: 'to read your Health data', HealthUpdate: 'to save workouts to Health', LocationWhenInUse: 'to use your location while you use it',
    LocationAlwaysAndWhenInUse: 'to use your location, even when it’s closed', Motion: 'to see your motion and fitness activity', Camera: 'to use the camera',
    LocalNetwork: 'to find devices on your local network', SpeechRecognition: 'to use speech recognition', Microphone: 'to use the microphone',
  };
  const perms = APP.permissions.map((k) => ({ key: k, name: ASKS_FOR[k] ?? `to use ${words(k).toLowerCase()}`, why: PERMISSION_COPY[k] ?? 'do its job', group: groupOf(k) }));
  const groups = [...new Set(perms.map((p) => p.group))].map((g) => ({ g, items: perms.filter((p) => p.group === g) }));
</script>
<svelte:head><title>Permissions — App — The Engine Room</title></svelte:head>
<Wall><Layout>
{#snippet head()}
<LeafHead part="app" title="Permissions" line={C.privacy.line.eng} lineEli5={C.privacy.line.plain} />
{/snippet}
<Band ground="orange" label="Try the prompts">
  <Split>
    {#snippet intro()}
      <div class="stacked">
        <Masthead stack kicker="Asked of me: try it" lines={['Every time', 'it has to *ask*']} strap="iPhone never lets an app quietly help itself. The first time the app wants any of these, the phone stops and asks, in a box like this one, and the reason underneath is the app’s own. Answer each one and see the next." />
        <Stat value={APP.permissions.length} label="prompts the app can ever show, read from its project file" lead />
      </div>
    {/snippet}
    <PermissionPrompt items={perms} />
  </Split>
</Band>

<Band ground="cream" label="Permissions">
  <Masthead kicker="What each one is for" lines={['Asked of me']} />
  {#each groups as gr (gr.g)}
    <section class="grp">
      <h3 class="title">{gr.g}</h3>
      <ul class="cards sr-grid" data-kind="tiles">
        {#each gr.items as p (p.key)}
          <li>
            <span class="ico"><PermIcon name={p.key} /></span>
            <p class="er-name">{words(p.key)}</p>
            <p class="sub">To {p.why}.</p>
            {#if !eli}<code>NS{p.key}UsageDescription</code>{/if}
          </li>
        {/each}
      </ul>
    </section>
  {/each}
</Band>

<Band ground="petrol" label="Capabilities" fade>
  <Masthead kicker="Granted by Apple, signed into the app" lines={[`${APP.entitlements.length} things Apple`, 'had to allow first']} strap="These aren’t questions for me. They’re capabilities Apple has to approve before the app can ship at all, written into its signature." />
  <ul class="cards sr-grid" data-kind="tiles">
    {#each APP.entitlements as e (e)}
      <li><span class="ico"><PermIcon name={e} /></span><p class="er-name">{words(e)}</p><p class="sub">{ENTITLEMENT_COPY[e] ?? ''}</p></li>
    {/each}
  </ul>
</Band>

<PageFoot />
</Layout></Wall>

<style>
  .stacked { display: grid; gap: 36px; }
  .grp { display: flex; flex-wrap: wrap; gap: 20px 40px; padding: 28px 0 36px; border-top: 4px solid var(--p-text); }
  .grp .title { --title: clamp(1.5rem, 2.8cqi, 2.75rem); flex: 1 1 240px; }
  .grp .cards { flex: 3 1 420px; }
  .cards { min-width: 0; list-style: none; margin: 0; padding: 0; gap: 36px 28px; }
  .cards li { display: grid; gap: 8px; align-content: start; min-width: 0; }
  .cards p { margin: 0; }
  .ico { width: 84px; height: 84px; margin-bottom: 8px; }
  code { font-family: var(--font-mono); font-size: var(--fs-label); overflow-wrap: anywhere; }
</style>
