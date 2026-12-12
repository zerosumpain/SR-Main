<script lang="ts">
  // The run of posts as the design system's ledger (`.tbl`): a row per post,
  // newest first, with its place in the run, its date, the title (the row's
  // one link to the post), the excerpt and its tags. Used by /blog (every
  // post, numbered) and /blog/tag/[tag] (one subject's posts, unnumbered).
  //
  // Chrome, not content (decision 8): the notes-paper dialect stays in the
  // post body; the lists that lead to a post are the system's.
  import { isoDay, longDate, type ContentsPost } from './contents';

  let {
    posts,
    numbered = true,
    caption,
  }: {
    posts: ContentsPost[];
    /** Show each post's place in the run (1 = the newest, as the run is listed). */
    numbered?: boolean;
    /** A visually hidden caption naming the table. */
    caption: string;
  } = $props();
</script>

<div class="tbl-wrap">
  <table class="tbl pl">
    <caption class="pl-vh">{caption}</caption>
    <thead>
      <tr>
        {#if numbered}<th scope="col" class="right">No.</th>{/if}
        <th scope="col">Date</th>
        <th scope="col">Post</th>
        <th scope="col" class="pl-tags-col">Tags</th>
      </tr>
    </thead>
    <tbody>
      {#each posts as post, i (post.slug)}
        <tr>
          {#if numbered}<td class="num right">{i + 1}</td>{/if}
          <td class="pl-date">
            {#if post.publishedAt}<time datetime={isoDay(post.publishedAt)}>{longDate(post.publishedAt)}</time>{/if}
          </td>
          <td class="cell-wrap">
            <a class="cell-title pl-link" href="/blog/{post.slug}">{post.title}</a>
            {#if post.excerpt}<span class="pl-x">{post.excerpt}</span>{/if}
          </td>
          <td class="pl-tags-col">
            {#if post.tags?.length}
              <ul class="pl-tags" role="list" aria-label="Tags">
                {#each post.tags as tag (tag)}
                  <li><a class="tag" href="/blog/tag/{encodeURIComponent(tag)}">{tag}</a></li>
                {/each}
              </ul>
            {/if}
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
</div>

<style>
  .pl td {
    vertical-align: top;
  }
  .pl-date {
    color: var(--text-muted);
    white-space: nowrap;
  }
  .pl-link {
    text-decoration: none;
    font-size: var(--fs-body);
    line-height: 1.3;
  }
  .pl-link:hover {
    color: var(--accent);
  }
  .pl-link:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .pl-x {
    display: block;
    margin-top: 6px;
    max-width: 68ch;
    font-family: var(--font-body);
    font-size: var(--fs-body-sm);
    line-height: 1.55;
    color: var(--text-secondary);
    text-wrap: pretty;
  }
  .pl-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .pl-tags .tag {
    display: inline-block;
  }
  .pl-tags .tag:hover {
    border-color: var(--accent);
    color: var(--accent);
  }
  .pl-vh {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
  }
  /* A phone keeps the date, the title and the excerpt; the tags are one tap
     away on the post itself. */
  @media (max-width: 640px) {
    .pl-tags-col {
      display: none;
    }
    .pl-date {
      white-space: normal;
      min-width: 7ch;
    }
  }
</style>
