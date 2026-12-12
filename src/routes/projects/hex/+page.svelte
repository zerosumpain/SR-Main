<script lang="ts">
  // The local stand-in for Hex. In production the gateway routes /projects/hex/
  // to the standalone SR-Hex app, so this only renders where that app is not
  // connected. A Report on the design system: the cover, then one band.
  import PageFrame from '$lib/components/sr/PageFrame.svelte';
  import CoverBand from '$lib/components/sr/CoverBand.svelte';
  import SectionHead from '$lib/components/sr/SectionHead.svelte';
</script>

<svelte:head>
  <title>Hex — Strange Ramblings</title>
  <meta name="description" content="A standalone hex conquest game, reinforcement-learning lab, and custom rule forge." />
</svelte:head>

<PageFrame type="report" path="/projects/hex">
  {#snippet head()}
    <CoverBand
      kicker="Projects · Strategy · learning · possibility"
      title={['Hex']}
      strap="A world to conquer. An intelligence to grow. Build an isometric hex world, choose your rivals, and make the rules. Play yourself, watch the AI compete, or train it through headless matches."
    />
  {/snippet}
  <section class="band">
    <div class="inner">
      <SectionHead kicker="A / Where it lives" title={['Not connected', 'here yet']} />
      <p class="lede">The game lives in its own SR-Hex repository. This installation has not connected the standalone game yet.</p>
      <p class="note"><a class="link" href="/projects">← Back to projects</a></p>
    </div>
  </section>
</PageFrame>
