<script lang="ts">
  // /trips is a WORKBENCH on the design system (decision 8, 2026-12-12): each
  // page wears PageFrame type="workbench" itself. Until then every page here
  // was written in the notebook (notes-paper: ink cover, torn edge, ruled
  // cream paper, index cards); that dialect stays with the blog post body.
  // The decision cards' shared marks (dx- classes only) load here once.
  import '$lib/components/trips/decisions/decisions.css';

  let { children } = $props();
</script>

{@render children()}
