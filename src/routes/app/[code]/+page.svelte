<script lang="ts">
  // The link one person is sent: three steps on their iPhone, or a QR code to
  // get there from anywhere else.
  import WelcomeFrame from '$lib/components/welcome/WelcomeFrame.svelte';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();
</script>

<svelte:head>
  <title>Get SR — Strange Ramblings</title>
  <meta name="robots" content="noindex, nofollow" />
</svelte:head>

<WelcomeFrame path="/app" kicker="The iPhone app" title="Hi {data.name}." lede="Two taps on your iPhone, then the app is built for it.">
  {#if data.device === 'elsewhere'}
    <section class="card" data-card="scan">
      <div class="card-head"><h2 class="card-title as-text">Open this on your iPhone</h2></div>
      <p class="card-body">Point the iPhone's camera at this, and open the link in Safari.</p>
      {#if data.qr}<img class="qr" src={data.qr} alt="QR code for this link" width="220" height="220" />{/if}
    </section>
  {:else if data.device === 'ios-other'}
    <section class="card" data-card="safari">
      <div class="card-head"><h2 class="card-title as-text">Open this in Safari</h2></div>
      <p class="card-body">This browser cannot pass the profile to Settings. Copy the address below and open it in Safari.</p>
      <code class="link-code">{data.link}</code>
    </section>
  {:else}
    <section class="card" data-card="steps">
      <ol class="w-how">
        <li>
          <span class="w-num">01</span>
          <span>Tap the button, then <strong>Allow</strong>.</span>
        </li>
        <li>
          <span class="w-num">02</span>
          <span>Open <strong>Settings</strong> → <strong>Profile Downloaded</strong> → <strong>Install</strong>. It only tells the site this phone's ID; nothing stays installed.</span>
        </li>
        <li>
          <span class="w-num">03</span>
          <span>You come back here. The app takes about half an hour to build for your phone — then install it from <strong>strangeramblings.com/app</strong>. The first time it opens, iOS asks you to turn on Developer Mode; that page says how.</span>
        </li>
      </ol>
      <div class="actions"><a class="cta" href="/app/{data.code}/profile" data-action="profile">Get the profile</a></div>
      <p class="card-body">Already have the app? <a class="link" href={data.open} data-action="open">Open SR</a> and this link connects the phone as you instead.</p>
    </section>
  {/if}
</WelcomeFrame>

<style>
  .qr {
    align-self: flex-start;
    border: 1px solid var(--line-strong);
    padding: 8px;
    /* A QR code keeps a light well in both themes, for the camera. */
    background: var(--chrome-ink);
    image-rendering: pixelated;
  }
  .link-code {
    display: block;
    font-family: var(--font-code);
    font-size: var(--fs-label-xs);
    overflow-wrap: anywhere;
    background: var(--bg-section);
    padding: 6px 8px;
    border-radius: 0;
  }
</style>
