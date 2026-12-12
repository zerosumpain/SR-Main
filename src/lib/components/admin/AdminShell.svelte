<script lang="ts">
  // Admin is a WORKBENCH family (design system D1). The shell wears the system
  // through `SrScope`: the `.sr-page` fence the vocabulary sits under, and the
  // site theme (night by default; the toggle lives at the right end of
  // AdminTopNav). Each page opens with PageHeader, which renders the
  // workbench's ink TitleBand.
  import { page } from '$app/state';
  import SrScope from '$lib/components/sr/SrScope.svelte';
  import AdminTopNav from './AdminTopNav.svelte';
  import AdminSubNav from './AdminSubNav.svelte';

  let { children } = $props();
</script>

<SrScope type="workbench" class="admin-shell">
  <AdminTopNav />
  <AdminSubNav />
  {#if !page.data.isOwner}
    <!-- Admin showcase ($lib/server/showcase): what is shown is redacted in
         each load, and the server refuses every change. -->
    <p class="showcase-note">Showcase · read-only. Personal details and secrets are left out, and nothing here can be changed.</p>
  {/if}
  <main class="admin-content">
    {@render children()}
  </main>
</SrScope>

<style>
  .admin-content {
    min-width: 0;
  }
  .showcase-note {
    margin: 0;
    padding: 8px var(--gutter);
    border-bottom: 1px solid var(--line-hair);
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: var(--tracking-note);
    color: var(--text-secondary);
  }
</style>
