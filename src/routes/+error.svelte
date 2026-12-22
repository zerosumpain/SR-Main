<script lang="ts">
  // What a missing or broken page says. The client loads this file with every
  // page, the front page included, so it stays this small and uses only the
  // header the front page already has.
  import { page } from '$app/state';
  import PageHeader from '$lib/components/PageHeader.svelte';
  import SrScope from '$lib/components/sr/SrScope.svelte';

  const missing = $derived(page.status === 404);
</script>

<svelte:head><title>{missing ? 'Not here' : 'Something broke'} · Strange Ramblings</title></svelte:head>

<SrScope>
  <PageHeader title="strange ramblings" titleHref="/" />
  <main>
    <h1>{missing ? 'There is no page here' : 'This page would not open'}</h1>
    <p>
      {missing ? 'It may have moved, or it may not be shared with you.' : 'That is a fault on this side. Try again in a minute.'}
    </p>
    <p><a class="cta" href="/">Go to the front page</a></p>
  </main>
</SrScope>

<style>
  main {
    padding: clamp(48px, 12vh, 140px) clamp(16px, 3vw, 44px);
  }
  h1 {
    margin: 0;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-title-band);
    line-height: 1;
    letter-spacing: var(--tracking-heading);
    text-transform: var(--case-title);
  }
  p {
    margin: 20px 0 0;
    font-size: var(--fs-body-lg);
    line-height: 1.5;
  }
</style>
