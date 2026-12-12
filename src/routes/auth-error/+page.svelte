<script lang="ts">
  import Layout from '$lib/components/sr/Layout.svelte';
  // The auth gate's failure page: a small WORKBENCH (decision 1) — the title
  // band, then one band with the way back. Like /login it wears the system's
  // scope but not the site bar (carved out in `site-nav.ts`).
  import { page } from '$app/state';
  import SrScope from '$lib/components/sr/SrScope.svelte';
  import TitleBand from '$lib/components/sr/TitleBand.svelte';
  import SiteFooter from '$lib/components/SiteFooter.svelte';

  const error = page.url.searchParams.get('error') || 'Unknown error';
</script>

<svelte:head>
  <title>Auth Error — Strange Ramblings</title>
</svelte:head>

<SrScope type="workbench">
  <Layout fallback="stream">
  {#snippet head()}
  <TitleBand kicker="Strange Ramblings · Sign in" title={['Access denied']} />
  {/snippet}
  <section class="band">
    <div class="inner">
      <p class="lede">
        {#if error === 'AccessDenied'}
          Your account is not authorized to access this site.
        {:else}
          Something went wrong during sign in. Please try again.
        {/if}
      </p>
      <div class="actions">
        <a class="cta" href="/login">Try again</a>
        <a class="btn" href="/welcome">Ask for access</a>
      </div>
    </div>
  </section>
  </Layout>
  <SiteFooter variant="compact" />
</SrScope>
