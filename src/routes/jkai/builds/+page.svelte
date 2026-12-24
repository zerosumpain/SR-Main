<script lang="ts">
  import BuildArchive from '$lib/components/builds/BuildArchive.svelte';
  import DaydreamShell from '$lib/components/jkai/daydream/hub/DaydreamShell.svelte';
  import SrScope from '$lib/components/sr/SrScope.svelte';
  import { developRooms } from '$lib/builds/develop-nav';

  let { data } = $props();
</script>

<svelte:head><title>Earlier builds · jkai</title></svelte:head>

<SrScope themed={false} type="workbench">
  <DaydreamShell
    path="/jkai/builds"
    kicker="jkai · Made here"
    title={['Earlier builds']}
    compactCover
    standfirst="The apps and explainers jkai has made, and the changes the site used to build for itself."
    tabs={developRooms()}
    active="builds"
    footer={['strangeramblings.com/jkai/builds', data.member ? 'Look, but not change' : 'Owner only']}
  >
    <section class="band">
      <div class="inner"><BuildArchive rows={data.rows} lanes={data.lanes} member={data.member} /></div>
    </section>
  </DaydreamShell>
</SrScope>

<style>
  .band { --band-y-section: 28px; }
</style>
