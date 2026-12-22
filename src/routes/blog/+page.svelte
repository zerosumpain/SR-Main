<script lang="ts">
  // Writing — the journal index, as a Report (decision 1): the ink cover with
  // the state of the run (posts, subjects, the year it began), then lettered
  // bands — the newest post, the ledger of everything, the subjects.
  //
  // The notes-paper dialect (pencil dots, tallies, ink rings, the ruled sheet)
  // is the POST BODY's (decision 8) and stays there; the index is chrome and
  // speaks the system.
  //
  // The posts promise is STREAMED, so the cover paints before the list
  // resolves. The deck's figures therefore sit inside `{#await}`, each holding
  // its place with an em dash until the numbers land.
  import PageFrame from '$lib/components/sr/PageFrame.svelte';
  import CoverBand from '$lib/components/sr/CoverBand.svelte';
  import SectionHead from '$lib/components/sr/SectionHead.svelte';
  import type { StatTile } from '$lib/components/sr/StatDeck.svelte';
  import PostLedger from '$lib/components/blog/contents/PostLedger.svelte';
  import { firstYear, isoDay, longDate, postCount, subjects, type ContentsPost } from '$lib/components/blog/contents/contents';
  import { fade } from 'svelte/transition';
  import { dur } from '$lib/motion';

  let { data } = $props();

  const COVER = {
    kicker: 'Writing · the journal',
    title: ['Words.', 'Read some here.'],
    strap: "The things I'm thinking about, working on, and shipping. Most recent first.",
  };

  function deck(posts: ContentsPost[] | null): StatTile[] {
    return [
      { label: 'Posts', value: posts ? String(posts.length) : '—', sub: 'Published to date' },
      { label: 'Subjects', value: posts ? String(subjects(posts).length) : '—', sub: 'Tags in use' },
      { label: 'Since', value: (posts && firstYear(posts)) || '—', sub: 'First entry' },
    ];
  }
</script>

<svelte:head>
  <title>Writing — Strange Ramblings</title>
  <meta name="description" content="Writing about code, design, and building things." />
  <meta property="og:title" content="Writing — Strange Ramblings" />
  <meta property="og:description" content="Writing about code, design, and building things." />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="https://strangeramblings.com/blog" />
</svelte:head>

<PageFrame type="report" path="/blog" footer={['strangeramblings.com/blog · journal', 'Most recent first', 'Written by hand']}>
  <!-- The cover waits on the same promise as the body, so it can be the
       layout's head: the deck shows blanks until the posts arrive. -->
  {#snippet head()}
    {#await data.posts}
      <CoverBand {...COVER} deck={deck(null)} />
    {:then posts}
      <CoverBand {...COVER} deck={deck(posts)} />
    {/await}
  {/snippet}
  {#await data.posts}
    <section class="band" aria-busy="true">
      <div class="inner">
        <div class="empty"><p class="kicker">Loading</p><p>Fetching the run of posts.</p></div>
      </div>
    </section>
  {:then posts}

    {#if posts.length === 0}
      <section class="band">
        <div class="inner">
          <SectionHead kicker="A / The ledger" title={['Everything', 'written down']} />
          <div class="empty"><p class="kicker">Nothing yet</p><p>Nothing published yet.</p></div>
        </div>
      </section>
    {:else}
      {@const latest = posts[0]}
      {@const tags = subjects(posts)}
      <section class="band" aria-labelledby="latest-sh">
        <div class="inner">
          <SectionHead id="latest-sh" kicker="A / Latest" title={['The newest', 'entry']} strap="The most recent post, in full in the ledger below as number one." />
          <article class="latest" aria-labelledby="latest-h">
            <p class="kicker latest-k">
              {#if latest.publishedAt}<time datetime={isoDay(latest.publishedAt)}>{longDate(latest.publishedAt)}</time>{:else}Undated{/if}
            </p>
            <h3 class="latest-title" id="latest-h"><a href="/blog/{latest.slug}">{latest.title}</a></h3>
            {#if latest.excerpt}<p class="latest-x">{latest.excerpt}</p>{/if}
            <div class="actions">
              <a class="cta" href="/blog/{latest.slug}">Read it</a>
              {#each latest.tags ?? [] as tag (tag)}
                <a class="tag" href="/blog/tag/{encodeURIComponent(tag)}">{tag}</a>
              {/each}
            </div>
          </article>
        </div>
      </section>

      <section class="band tint" aria-labelledby="ledger-h">
        <div class="inner">
          <SectionHead
            id="ledger-h"
            kicker="B / The ledger"
            title={['Everything', 'written down']}
            strap="Newest at the top. The number is its place in the run, not a ranking."
          />
          <div in:fade={{ duration: dur(200) }}>
            <PostLedger {posts} caption="Every post, newest first" />
          </div>
        </div>
      </section>

      {#if tags.length}
        <section class="band" aria-labelledby="subjects-h">
          <div class="inner">
            <SectionHead id="subjects-h" kicker="C / Subjects" title={['What it', 'covers']} strap="Most written about first. Each one opens its own list." />
            <ul class="subjects sr-grid" data-kind="tiles" role="list">
              {#each tags as s (s.tag)}
                <li>
                  <a class="subject" href="/blog/tag/{encodeURIComponent(s.tag)}">
                    <span class="subject-name">{s.tag}</span>
                    <span class="subject-n">{postCount(s.count)}</span>
                  </a>
                </li>
              {/each}
            </ul>
          </div>
        </section>
      {/if}
    {/if}
  {/await}
</PageFrame>

<style>
  /* The newest post: a band, not a card (decision 6) — a hairline down its
     left in the accent, because it is the one entry that is "now". */
  .latest {

    padding-left: 20px;
    border-left: 2px solid var(--accent);
  }
  .latest-k {
    margin-bottom: 10px;
  }
  .latest-title {
    margin: 0 0 14px;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: clamp(26px, 3vw, 38px);
    line-height: var(--lh-display);
    letter-spacing: var(--tracking-display);
    text-wrap: balance;
  }
  .latest-title a {
    color: var(--text-primary);
    text-decoration: none;
  }
  .latest-title a:hover {
    color: var(--accent-text);
  }
  .latest-title a:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 3px;
  }
  .latest-x {
    margin: 0 0 20px;
    font-size: var(--fs-body);
    line-height: 1.6;
    color: var(--text-secondary);
    text-wrap: pretty;
  }
  .latest .actions {
    align-items: center;
  }

  /* The subjects: a ruled list, two or three to a row on a wide screen. */
  .subjects {
    display: grid;
    --layout-tile-min: var(--layout-card-min);
    margin: 0;
    padding: 0;
    column-gap: 28px;
    list-style: none;
    row-gap: 0;
  }
  .subjects li {
    border-top: 1px solid var(--line);
  }
  .subject {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    min-height: 44px;
    padding: 12px 16px 12px 0;
    color: var(--text-primary);
    text-decoration: none;
  }
  .subject:hover .subject-name {
    color: var(--accent-text);
  }
  .subject:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  .subject-name {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-body);
    overflow-wrap: anywhere;
  }
  .subject-n {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: var(--tracking-label);
    text-transform: uppercase;
    color: var(--text-muted);
    white-space: nowrap;
  }

  @media print {
    :global(.hs-grain),
    :global(.hs-foot),
    :global(body::after) {
      display: none !important;
    }
  }
</style>
