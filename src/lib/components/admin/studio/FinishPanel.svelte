<script lang="ts">
  // The design studio's Finish: how things move, and the texture over the page.
  import KnobPanel from './KnobPanel.svelte';
  import type { PanelProps } from './panel';
  import StudioRange from './StudioRange.svelte';

  let { layer, inherited, edit, commit, site }: PanelProps = $props();
</script>

<KnobPanel section="finish" {layer} {inherited} {edit} {commit} {site} after={strength} />

{#snippet strength(group: string)}
  {#if group === 'Texture'}
    <div id="ctl-grain">
      <StudioRange
        setting="grain"
        label="How strong"
        help="Turn it down for a clean screen look."
        value={layer.grain === undefined ? null : Math.round(layer.grain * 100)}
        fallback={Math.round((inherited.grain ?? 1) * 100)}
        min={0}
        max={100}
        step={5}
        format={(v) => (v === 0 ? 'None' : `${v}%`)}
        resetLabel={site ? 'Back to the original' : 'Same as the rest of the site'}
        onchange={(v) => edit((l) => (v === null ? delete l.grain : (l.grain = v / 100)), false)}
        oncommit={commit}
      />
    </div>
  {/if}
{/snippet}
