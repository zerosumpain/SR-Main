<svelte:head><title>Security — Admin</title></svelte:head>
<script lang="ts">
  import PageWrap from '$lib/components/admin/PageWrap.svelte';
  import PageHeader from '$lib/components/admin/PageHeader.svelte';
  import AttentionMark from '$lib/components/admin/AttentionMark.svelte';
  import Hosts from './Hosts.svelte';
  import Advisories from './Advisories.svelte';

  let { data, form } = $props();
</script>

<PageWrap>
  {#snippet head()}
    <PageHeader
      title="Security"
      sub="What each machine blocks and allows, who may sign in, and the known holes in what is running."
    />
  {/snippet}

  <nav class="nm-tabs" aria-label="Security">
    <a class="nm-tab" class:active={!data.advisories} aria-current={data.advisories ? undefined : 'page'} href="/admin/access/security" data-sveltekit-noscroll>Machines and access</a>
    <a class="nm-tab" class:active={!!data.advisories} aria-current={data.advisories ? 'page' : undefined} href="?tab=advisories" data-sveltekit-noscroll>Advisories<!-- Advisories are all that light Security in the menu, so its mark belongs on this tab.
    -->{#await data.menuMarks then marks}<AttentionMark mark={marks?.['/admin/access/security']} />{/await}</a>
  </nav>

  {#if data.advisories}
    <Advisories data={data.advisories} {form} />
  {:else if data.posture}
    <Hosts data={data.posture} />
  {/if}
</PageWrap>
