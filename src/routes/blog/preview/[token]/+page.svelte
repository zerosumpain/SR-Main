<svelte:head>
  <title>{data.post.title} (Draft) — Strange Ramblings</title>
  <meta name="description" content={data.post.excerpt} />
  <meta name="robots" content="noindex" />
  <meta property="og:title" content={data.post.title} />
  <meta property="og:description" content={data.post.excerpt} />
  <meta property="og:type" content="article" />
  {#if data.post.coverImageUrl}
    <meta property="og:image" content={data.post.coverImageUrl} />
  {/if}
</svelte:head>

<script lang="ts">
  import Layout from '$lib/components/sr/Layout.svelte';
  import PageFrame from '$lib/components/sr/PageFrame.svelte';
  import PostSheet from '$lib/components/blog/PostSheet.svelte';
  import { stripReferences } from '$lib/blog/references';

  let { data } = $props();

  // The preview's payload carries no reading time; it is the published
  // page's sum exactly (blog/[slug]/+page.server.ts): the stored source with
  // its sources stripped, tags out, words over 220 a minute, at least one.
  const readingTime = $derived(
    Math.max(
      1,
      Math.round(
        stripReferences(data.post.content)
          .replace(/<[^>]+>/g, ' ')
          .trim()
          .split(/\s+/)
          .filter(Boolean).length / 220,
      ),
    ),
  );
</script>

<!-- The frame says it is a draft in its note strip; the sheet stamps it too. -->
<PageFrame
  type="report"
  path="/blog/preview"
  footer={['strangeramblings.com/blog · draft preview', 'Not published', 'Not indexed']}
  note="Draft preview"
>
<Layout>

<!-- The same sheet /blog/[slug] renders, so what the author reviews here is
     what publishes: same body, same faces, same sources. A preview adds the
     draft stamp and note, and has no reading beacon and no responses. -->
<div class="np-paper np-desk pp-desk">
  <PostSheet
    post={data.post}
    {readingTime}
    articleHtml={data.articleHtml}
    toc={data.toc}
    references={data.references}
    bodyFontVar={data.bodyFontVar}
    preview
  >
    {#snippet banner()}
      <p class="pp-draft-note">Draft preview — this post has not been published</p>
    {/snippet}
    {#snippet foot()}
      <a href="/blog" class="pp-turn">← Back to writing</a>
    {/snippet}
  </PostSheet>
</div>
</Layout>
</PageFrame>

<style>
  .pp-draft-note {
    margin: 0;
  }
</style>
