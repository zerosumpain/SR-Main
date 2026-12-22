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
  import type { Attention } from './attention';
  let { children } = $props();

  type Sent = Attention | Promise<Attention | null> | null | undefined;
  const now = (sent: Sent): Attention | null => (sent instanceof Promise ? null : (sent ?? null));

  // Named so that no page can send a field over it: Connections has an `attention`.
  // The marks come with the page when a reading is to hand, and just after it
  // when not. The last ones stay up until then, so the menu does not blink.
  let attention = $state.raw<Attention>(now(page.data.menuMarks as Sent) ?? {});
  $effect(() => {
    const sent = page.data.menuMarks as Sent;
    let current = true;
    void Promise.resolve(sent).then((marks) => {
      if (current && marks) attention = marks;
    });
    return () => {
      current = false;
    };
  });
</script>

<SrScope type="workbench" class="admin-shell">
  <AdminTopNav {attention} />
  <AdminSubNav {attention} />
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
