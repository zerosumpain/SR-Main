<script lang="ts">
  // The install page a phone without TestFlight is sent to: one button, and
  // what to do when iOS asks whether to trust it.
  import WelcomeFrame from '$lib/components/welcome/WelcomeFrame.svelte';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  const when = (iso: string | null) =>
    iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
  const listed = $derived(data.enrolled ? (data.build?.devices ?? []).includes(data.enrolled) : true);
</script>

<svelte:head>
  <title>Install SR — Strange Ramblings</title>
  <meta name="robots" content="noindex, nofollow" />
</svelte:head>

<WelcomeFrame path="/install" kicker="The iPhone app" title="Install SR" lede="Open this page on the iPhone itself, in Safari.">
  {#if data.enrolled}
    <section class="card" data-card="enrolled">
      <p class="card-body lead" role="status">
        Got it — {data.enrolled} is on the list.
        {#if !listed}A copy that installs on it is being built; that takes about half an hour. Come back to this page then.{/if}
      </p>
    </section>
  {/if}

  <section class="card" data-card="install">
    <div class="card-head"><h2 class="card-title as-text">{data.install ? 'Install' : 'Not ready yet'}</h2></div>
    {#if data.build === undefined}
      <p class="err" role="alert">The app cannot be fetched right now. Try again in a few minutes.</p>
    {:else if data.install && data.build}
      <p class="card-body">Version {data.build.version}, built {when(data.build.builtAt)}. It installs on: {data.build.devices.join(', ') || 'the listed phones'}.</p>
      <div class="actions"><a class="cta" href={data.install} data-action="install">Install the app</a></div>
      {#if data.running}<p class="card-body">A newer copy is being built. Installing now is fine; this page will offer the new one when it is ready.</p>{/if}
    {:else}
      <p class="card-body">{data.running ? 'The first copy is being built — about half an hour. Come back to this page then.' : 'No copy has been built yet. Ask John to start one.'}</p>
    {/if}
  </section>

  <section class="card" data-card="trust">
    <div class="card-head"><h2 class="card-title as-text">After you tap Install</h2></div>
    <ol class="w-how">
      <li><span class="w-num">01</span><span>Tap Install when the phone asks. Nothing happens here — iOS installs in the background. Go to the Home Screen and wait for the SR icon's progress ring to finish, up to a minute or two. An update replaces the app you have.</span></li>
      <li><span class="w-num">02</span><span>If it says “Unable to install”, this phone is not in this copy yet — wait for the next one.</span></li>
      <li><span class="w-num">03</span><span>The first time, it says “Developer Mode required”: Settings → Privacy &amp; Security → Developer Mode (at the bottom) → on, restart, then confirm Turn On.</span></li>
      <li><span class="w-num">04</span><span>Open it and sign in with your Apple ID. That is how the app knows it is yours.</span></li>
    </ol>
  </section>
</WelcomeFrame>
