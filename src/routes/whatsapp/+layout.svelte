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
  import { isItemActive, subnavFor } from '$lib/nav/site-nav';
  import ThemeToggle from '$lib/components/sr/ThemeToggle.svelte';

  let { children } = $props();
  const path = $derived(page.url.pathname);
  const cells = $derived(subnavFor(path, !!page.data.isOwner));
</script>

<SrScope type="workbench" class="admin-shell">
  <SiteHeader isOwner={!!page.data.isOwner}>
    {#snippet right()}<span class="theme"><ThemeToggle /></span>{/snippet}
  </SiteHeader>
  <!-- On a phone the bar has no room left for the section's own pages. -->
  <nav class="phone-nav" aria-label="WhatsApp pages">
    {#each cells as c (c.href)}
      <a href={c.href} class="section-tab" aria-current={isItemActive(c, path) ? 'page' : undefined}>{c.label}</a>
    {/each}
  </nav>
  <main>
    {@render children()}
  </main>
</SrScope>

<style>
  /* "whatsapp" is too long for the site bar on a phone: let it give way rather
     than push the bar off the screen. Here, not in SiteHeader, because other
     apps hold a copy of that file. */
  @media (max-width: 640px) {
    :global(header.site-nav-bar .hdr-title) { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  }
  main {
    min-width: 0;
  }
  .theme {
    display: inline-flex;
    align-items: center;
  }
  .phone-nav {
    display: none;
  }
  @media (max-width: 640px) {
    .theme {
      display: none;
    }
    .phone-nav {
      display: flex;
      gap: 0.35rem;
      padding: 7px 16px;
      overflow-x: auto;
      scrollbar-width: none;
      border-bottom: 1px solid var(--line-hair);
    }
    .phone-nav a {
      flex: none;
    }
  }
</style>
