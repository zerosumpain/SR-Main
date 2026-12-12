<script lang="ts">
  import Layout from '$lib/components/sr/Layout.svelte';
  // The sign-in page: a small WORKBENCH (decision 1) — the title band, then
  // one band with the one action. It wears the system's scope (theme, the
  // `.sr-page` fence) but NOT the site bar: /login is carved out of the shared
  // nav (`site-nav.ts`), because every owner-only cell on it bounces straight
  // back here.
  import { page } from '$app/state';
  import SrScope from '$lib/components/sr/SrScope.svelte';
  import TitleBand from '$lib/components/sr/TitleBand.svelte';
  import GoogleButton from '$lib/components/welcome/GoogleButton.svelte';
  import SiteFooter from '$lib/components/SiteFooter.svelte';

  const callbackUrl = $derived(page.url.searchParams.get('callbackUrl') || '/');
</script>

<svelte:head>
  <title>Sign In — Strange Ramblings</title>
</svelte:head>

<SrScope type="workbench" class="auth-page">
  <Layout fallback="stream">
  {#snippet head()}
  <TitleBand kicker="Strange Ramblings" title={['Sign in']} strap="Access is by invitation. Sign in with the Google account John knows about." />
  {/snippet}
  <section class="band">
    <div class="inner">
      <div class="auth-col">
        <GoogleButton {callbackUrl} />
        <p class="note">Access restricted to authorised accounts. Not invited? <a class="link" href="/welcome">Ask for access</a> · <a class="link" href="/">Back to the site</a></p>
      </div>
    </div>
  </section>
  </Layout>
  <SiteFooter variant="compact" />
</SrScope>

<style>
  .auth-col {
    max-width: 24rem;
  }
</style>
