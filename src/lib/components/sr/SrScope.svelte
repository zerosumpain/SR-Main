<script lang="ts">
  // The design system's scope, for a frame that is not PageFrame (a section's
  // own shell: AdminShell, an app layout). It does the two things PageFrame
  // does around its HealthShell, and nothing else:
  //
  //  * `.sr-page` — the fence sr-system.css's vocabulary sits under;
  //  * the theme — `.sr-dark` rendered by the server from the cookie, and
  //    <html data-sr-theme> stamped on mount (cleared on unmount) so portals
  //    and the overscroll follow. `themed={false}` keeps paper for a frame whose
  //    insides have not moved yet.
  import type { Snippet } from 'svelte';
  import { stampSiteTheme, useSiteTheme } from '$lib/theme/site-theme.svelte';

  let {
    themed = true,
    type = null,
    class: cls = '',
    children,
  }: { themed?: boolean; type?: 'report' | 'workbench' | null; class?: string; children: Snippet } = $props();

  const theme = useSiteTheme();
  const night = $derived(themed && (theme?.value ?? 'night') === 'night');

  $effect(() => {
    if (!themed) return;
    stampSiteTheme(night ? 'night' : 'day');
    return () => stampSiteTheme(null);
  });
</script>

<div class="sr-page sr-scope {cls}" class:sr-dark={night} data-page-type={type ?? undefined}>
  {@render children()}
</div>

<style>
  .sr-scope {
    background: var(--bg);
    color: var(--text-primary);
    min-height: 100dvh;
  }
</style>
