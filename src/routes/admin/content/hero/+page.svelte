<svelte:head><title>Front page — Admin</title></svelte:head>

<script lang="ts">
  import PageWrap from '$lib/components/admin/PageWrap.svelte';
  import PageHeader from '$lib/components/admin/PageHeader.svelte';
  import HeroTaglineControls from '$lib/components/admin/HeroTaglineControls.svelte';
  import ProjectsViewControls from '$lib/components/admin/ProjectsViewControls.svelte';
  import type { ActionData, PageData } from './$types';

  let { data, form }: { data: PageData; form: ActionData } = $props();
</script>

<!-- Only the tagline still reaches the front page. The background video, the
     activity rules and the animation went from the landing in the overhauls of
     2026-10-03 on, and their panels here changed nothing. -->
<PageWrap width="wide">
  {#snippet head()}
    <PageHeader title="Front page" sub="The line under the title on the front page, and how the projects page looks." />
  {/snippet}

  <HeroTaglineControls tagline={data.tagline} result={form} />
  <ProjectsViewControls view={data.projectsView} result={form} />
</PageWrap>
