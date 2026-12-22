<script lang="ts">
  // One poster: a flat ground colour, a label, a key, and one count made big.
  // `quiet` is the reason to say when its source isn't answering; the poster
  // then shows a dash and a hatched panel instead of its children, so a
  // builder never has to draw a figure that isn't there.
  import type { Snippet } from 'svelte';
  import type { Ground } from '$lib/now/palette';
  import Quiet from './Quiet.svelte';
  import Track from './Track.svelte';

  interface Props {
    /** The poster's address on the page: /now#crowd. */
    id: string;
    ground: Ground;
    label: string;
    /** What a mark stands for: one or more <Key>s, on the right of the label. */
    key?: Snippet;
    /** Said in the hatched panel when there is no figure to draw. */
    quiet?: string | null;
    /** Runs to the poster's edges: the child sets its own margins. */
    bare?: boolean;
    /** At least a window high (the default), or only as tall as what is in it. */
    tall?: boolean;
    children: Snippet;
  }
  let { id, ground, label, key, quiet = null, bare = false, tall = true, children }: Props = $props();
</script>

<Track {id}>
  <section class="poster" data-ground={ground} aria-labelledby="{id}-label" class:bare class:tall={tall && !quiet}>
    <div class="inside">
      <header>
        <h2 class="label" id="{id}-label">{label}</h2>
        {#if key && !quiet}<div class="keys">{@render key()}</div>{/if}
      </header>
      {#if quiet}<Quiet text={quiet} />{:else}{@render children()}{/if}
    </div>
  </section>
</Track>

<style>
  .poster { --pad: var(--gutter); container-type: inline-size; overflow: clip; }
  .inside { position: relative; display: flex; flex-direction: column; gap: 20px; min-height: inherit; padding: var(--pad); }
  .tall { min-height: calc(100svh - var(--site-nav-height)); }
  .bare > .inside { padding: 0; }
  /* A phone's window grows when its address bar goes. The poster fills the larger one, and its words keep off the strip that comes and goes. */
  :global([data-cuts]) .inside { padding-bottom: calc(var(--pad) + 100lvh - 100svh); }
  :global([data-cuts]) .bare > .inside { padding-bottom: calc(100lvh - 100svh); }
  .bare header { padding: var(--pad) var(--pad) 0; }
  header { position: relative; z-index: 2; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px 32px; }
  .keys { display: flex; flex-wrap: wrap; gap: 8px 28px; }
</style>
