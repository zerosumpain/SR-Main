<svelte:head>
  <title>Posts tagged '{data.tag}' — Strange Ramblings</title>
  <meta name="description" content="All posts tagged '{data.tag}'" />
  <meta property="og:title" content="Posts tagged '{data.tag}' — Strange Ramblings" />
  <meta property="og:description" content="All posts tagged '{data.tag}'" />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="https://strangeramblings.com/blog/tag/{data.tag}" />
</svelte:head>

<script lang="ts">
  // One subject's posts, as a Report (decision 1): the cover names the tag and
  // the size of its run, then one lettered band holds the system's ledger —
  // the same one /blog lists every post in, here without the run numbers.
  import PageFrame from '$lib/components/sr/PageFrame.svelte';
  import CoverBand from '$lib/components/sr/CoverBand.svelte';
  import SectionHead from '$lib/components/sr/SectionHead.svelte';
  import PostLedger from '$lib/components/blog/contents/PostLedger.svelte';
  import { firstYear, postCount, yearOf } from '$lib/components/blog/contents/contents';

  let { data } = $props();

  const latestYear = $derived(data.posts.length ? yearOf(data.posts[0].publishedAt) : null);
  const since = $derived(firstYear(data.posts));
</script>

<PageFrame
  type="report"
  path="/blog/tag/{data.tag}"
  footer={['strangeramblings.com/blog · journal', `Tagged ${data.tag}`, 'Most recent first']}
>
  {#snippet head()}
    <CoverBand
      kicker="Writing · subject"
      title={['Posts tagged', data.tag]}
      strap={data.posts.length > 0 ? `${postCount(data.posts.length)} on this subject, newest first.` : null}
      deck={[
        { label: 'Posts', value: String(data.posts.length), sub: 'With this tag' },
        { label: 'Since', value: since ?? '—', sub: 'First on it' },
        { label: 'Latest', value: latestYear ?? '—', sub: 'Most recent year' },
      ]}
    />
  {/snippet}

  <section class="band" aria-labelledby="tag-ledger-h">
    <div class="inner">
      <SectionHead id="tag-ledger-h" kicker="A / The ledger" title={['Everything', 'on it']}>
        {#snippet aside()}
          <a class="btn" href="/blog">← All writing</a>
        {/snippet}
      </SectionHead>
      {#if data.posts.length === 0}
        <div class="empty">
          <p class="kicker">Nothing here</p>
          <p>No posts found with this tag.</p>
          <a class="cta" href="/blog">All writing</a>
        </div>
      {:else}
        <PostLedger posts={data.posts} numbered={false} caption="Posts tagged {data.tag}, newest first" />
      {/if}
    </div>
  </section>
</PageFrame>
