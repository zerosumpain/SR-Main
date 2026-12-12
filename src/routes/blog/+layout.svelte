<script lang="ts">
  // The notes-paper kit's stylesheet loads here, once, for every /blog page.
  // Only the post body wears it now (decision 8: the notes-paper is the blog
  // POST's content dialect; the index, tag and frame are the system's). The
  // `.np-paper` scope that carries the kit's inks is set by the pages that use
  // it (the post and the share-link preview), INSIDE their PageFrame, so the
  // inks resolve against the site theme's tokens rather than the paper ones
  // outside the frame. The owner's editor lives under /admin and never loads
  // this.
  import '$lib/components/notes-paper/notes-paper.css';

  let { children } = $props();
</script>

{@render children()}
