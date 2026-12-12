<script lang="ts">
  // strangeramblings.com/app: install, or the newest copy, for a family phone.
  import WelcomeFrame from '$lib/components/welcome/WelcomeFrame.svelte';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();

  const when = (iso: string | null) =>
    iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
</script>

<svelte:head>
  <title>SR for iPhone — Strange Ramblings</title>
  <meta name="robots" content="noindex, nofollow" />
</svelte:head>

<WelcomeFrame
  path="/app"
  kicker="The iPhone app"
  title={data.known ? `SR for ${data.name}` : 'SR for iPhone'}
  lede={data.known ? null : 'This is where John’s family gets the app. Open the link John sent you on your iPhone, in Safari, and this page will know it’s you.'}
>
  {#if data.known}
    {#if data.added}
      <section class="card" data-card="added">
        <p class="card-body lead" role="status">
          Got it — {data.added} is on the list.
          {#if !data.included}It's being built for your phone now: about half an hour. Come back to this page then.{/if}
        </p>
      </section>
    {/if}

    {#if data.open}
      <section class="card" data-card="open">
        <div class="card-head"><h2 class="card-title as-text">Got the app?</h2></div>
        <p class="card-body">Open it from here and it connects this phone as you — the same link does both.</p>
        <div class="actions"><a class="btn" href={data.open} data-action="open">Open SR to connect</a></div>
      </section>
    {/if}
    <section class="card" data-card="install">
      {#if data.build === undefined}
        <p class="err" role="alert">The app cannot be fetched right now. Try again in a few minutes.</p>
      {:else if data.install && data.build && data.included}
        <div class="card-head"><h2 class="card-title as-text">Ready</h2></div>
        <p class="card-body">Version {data.build.version}, built {when(data.build.builtAt)}.</p>
        <div class="actions"><a class="cta" href={data.install} data-action="install">Install the app</a></div>
        <p class="card-body">Tap <strong>Install</strong> when the phone asks; the app appears on your Home Screen. Already have it? This updates it, and keeps you signed in. The app also tells you when a new version is ready.</p>
        <p class="card-body" data-note="wait">
          <strong>Nothing seems to happen?</strong> It is working: iOS installs in the background, with no message here.
          Go to the Home Screen and watch the SR icon — a small progress ring, for up to a minute or two. Open it once the
          ring has gone.
        </p>
        <p class="card-body" data-note="developer-mode">
          <strong>The first time</strong>, the app says <em>Developer Mode required</em>: iOS asks that of any app not from
          the App Store or TestFlight. Open <strong>Settings → Privacy &amp; Security → Developer Mode</strong> (right at the
          bottom), turn it on, let the phone restart, and confirm <strong>Turn On</strong>. Once is enough.
        </p>
      {:else if data.running}
        <div class="card-head"><h2 class="card-title as-text">Being built</h2></div>
        <p class="card-body">A copy for your phone is being built — about half an hour. Come back to this page then.</p>
      {:else}
        <div class="card-head"><h2 class="card-title as-text">Not ready for your phone</h2></div>
        <p class="card-body">The newest copy does not include your phone yet. Open the link John sent you again and do the profile step, or ask John.</p>
      {/if}
    </section>
  {/if}
</WelcomeFrame>
