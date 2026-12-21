<script lang="ts">
  // /whatsapp: jkai's WhatsApp — the groups and people it talks to, and the
  // phone it is paired with. It moved out of /admin/connections on 2026-12-21.
  // Owner only: nothing under /whatsapp is in the access catalogue, a public
  // path or a hook bypass, and every load and action asks isOwnerRequest too.
  //
  // It keeps the admin workbench's look (`.admin-shell` fences admin.css) under
  // the site's own bar.
  import '../../app.css';
  import '$lib/styles/nm-tokens.css';
  import '$lib/styles/admin.css';

  import { page } from '$app/state';
  import SiteHeader from '$lib/components/SiteHeader.svelte';
  import SrScope from '$lib/components/sr/SrScope.svelte';
  import ThemeToggle from '$lib/components/sr/ThemeToggle.svelte';

  let { children } = $props();
</script>

<SrScope type="workbench" class="admin-shell">
  <SiteHeader isOwner={!!page.data.isOwner}>
    {#snippet right()}<ThemeToggle />{/snippet}
  </SiteHeader>
  <main>
    {@render children()}
  </main>
</SrScope>

<style>
  main {
    min-width: 0;
  }
</style>
