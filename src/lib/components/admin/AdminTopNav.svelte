<script lang="ts">
  /**
   * The admin's bar: the site's own (`SiteHeader`), with ADMIN for a name, its
   * sections for cells and a mark on each one that wants looking at.
   */
  import { page } from '$app/state';

  import { placeOf, reachableSections } from '$lib/nav/admin-nav';
  import { sectionMark, totalMark, type Attention } from './attention';
  import AttentionMark from './AttentionMark.svelte';
  import SiteHeader from '../SiteHeader.svelte';
  import ThemeToggle from '$lib/components/sr/ThemeToggle.svelte';

  let { attention = {} }: { attention?: Attention } = $props();

  const path = $derived(page.url.pathname);
  const reach = $derived((page.data.navReach as string[] | undefined) ?? []);
  // The owner sees every section; an admin-showcase visitor only the pages
  // their grants open (root layout's `navReach`).
  const sections = $derived(reachableSections(page.data.isOwner ? null : reach));
  /** The overview is the name's own page, so the strip holds the other seven. */
  const overview = $derived(sections.find((s) => s.id === 'overview'));
  const strip = $derived(sections.filter((s) => s.id !== 'overview'));
  const here = $derived(placeOf(path, sections));
  const items = $derived(strip.map((s) => ({ label: s.label, href: s.href, match: () => here?.section.id === s.id })));

  /**
   * The way back, for a page BELOW the tabs: a post editor, a datastore
   * collection, one person. It goes to the tab that owns the page.
   *
   * A page that is itself a tab has no back cell. Its parent is /admin, which
   * the name beside it already is. Admin asks its own manifest and not
   * `parentHref()`, which would send /admin/access/security "up" to
   * /admin/access: another section's page.
   */
  const back = $derived.by((): { href: string; label: string } | null => {
    const clean = path.length > 1 ? path.replace(/\/+$/, '') : path;
    if (!here?.item || here.item.href === clean) return null;
    return { href: here.item.href, label: here.item.label };
  });
</script>

<div class="admin-top-nav">
  <SiteHeader
    isOwner={!!page.data.isOwner}
    {reach}
    {back}
    {items}
    own={{ label: 'Admin', href: overview ? '/admin' : (strip[0]?.href ?? '/admin') }}
    rows={1}
  >
    {#snippet after({ href, current }: { href: string; current: boolean })}
      {@const of = strip.find((s) => s.href === href)}
      {#if of}
        <AttentionMark mark={sectionMark(of, attention)} onInk={!current} />
      {:else if overview}
        <AttentionMark mark={totalMark(attention)} onInk={!current} />
      {/if}
    {/snippet}
    {#snippet right()}<ThemeToggle />{/snippet}
  </SiteHeader>
</div>

<style>
  /* No box of its own, or the bar would stick inside it and not to the page. */
  .admin-top-nav {
    display: contents;
  }
  /* Narrower than this the seven sections and a back cell do not all fit, and a
     strip that scrolls hides whichever is last. AdminSubNav's section cell
     takes over at the same width. */
  @media (max-width: 1239px) {
    .admin-top-nav :global(.hdr-cells) {
      display: none;
    }
    .admin-top-nav :global(.site-nav-bar .hdr-back.in-strip) {
      display: inline-flex;
    }
  }
</style>
