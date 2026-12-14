<script lang="ts">
  /**
   * The design cog: the owner's way into the design studio from any bar,
   * opened on the page it was pressed on, so a change can be made for that
   * page alone, its section, or every page. Rendered by SiteHeader,
   * AdminTopNav and the jkai HubHeader.
   *
   * It shows only when the session itself says owner (`page.data.isOwner ===
   * true`): never for a member, a signed-out reader, the owner viewing as
   * someone else, or a render outside a request. `allowed` lets a bar add its
   * own condition (SiteHeader's `isOwner` prop).
   *
   * BYTE-SHARED with SR-Drive and SR-Health (shared-with-extracted.json), as
   * SiteHeader is: the studio lives in Main, so the link is a full page load.
   */
  import { page } from '$app/state';
  import { currentPath } from '$lib/nav/page-path';

  let { allowed = true }: { allowed?: boolean } = $props();

  const STUDIO = '/admin/estate/design-system/studio';
  const path = $derived(currentPath());
  /**
   * Strictly the owner: "unknown" (no request, no layout data) means hide.
   * SR-Health sets isOwner for a read-only health reader too, so their bar
   * keeps its cells; `healthReadOnly` tells them apart.
   */
  function signedInOwner(): boolean {
    try {
      return page.data?.isOwner === true && page.data?.healthReadOnly !== true;
    } catch {
      return false;
    }
  }
  const show = $derived(allowed && signedInOwner());
  const href = $derived(path && path !== STUDIO ? `${STUDIO}?page=${encodeURIComponent(path)}` : STUDIO);
</script>

{#if show}
  <a
    class="design-cog"
    {href}
    title="Design this page"
    aria-label="Design studio: change how this page, or every page, looks"
    aria-current={path === STUDIO ? 'page' : undefined}
    data-sveltekit-reload
  >
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" aria-hidden="true">
      <path
        d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"
        stroke="currentColor"
        stroke-width="1.6"
      />
      <circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="1.6" />
    </svg>
  </a>
{/if}

<style>
  /* A full-height cell on the ink bar, like the home icon. */
  .design-cog {
    display: inline-flex;
    align-items: center;
    align-self: stretch;
    flex: none;
    padding: 0 14px;
    border-left: 1px solid color-mix(in srgb, var(--chrome-ink, #ede4d4) 14%, transparent);
    color: color-mix(in srgb, var(--chrome-ink, #ede4d4) 72%, transparent);
    transition: color 0.2s var(--ease-out), background 0.2s var(--ease-out);
  }
  .design-cog:hover {
    color: var(--accent-on-dark);
    background: color-mix(in srgb, var(--chrome-ink, #ede4d4) 7%, transparent);
  }
  .design-cog svg {
    display: block;
    transition: transform 0.4s var(--ease-out);
  }
  .design-cog:hover svg {
    transform: rotate(60deg);
  }
  .design-cog[aria-current='page'] {
    color: var(--text-primary);
    background: var(--bg);
    box-shadow: inset 0 -2px 0 var(--accent);
  }
  @media (prefers-reduced-motion: reduce) {
    .design-cog svg {
      transition: none;
    }
  }
</style>
