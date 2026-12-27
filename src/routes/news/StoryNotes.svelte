<script lang="ts">
  // The small print under a headline, on the board and in the list alike:
  // where it is from, what it means to me, and the two other ways into it.
  import type { NewsStory } from '$lib/news/types';
  import type { StoryCorrelation } from '$lib/news/desk';
  import { full, plural } from '$lib/now/maths';

  interface Props {
    story: NewsStory;
    why?: StoryCorrelation;
    read: boolean;
    kept: boolean;
    /** The figures the line does not show large, said first. */
    figures?: string;
    /** The note daydream wrote on it. */
    note?: string;
  }
  let { story, why, read, kept, figures, note }: Props = $props();
  const said = $derived([
    figures,
    story.domain.replace(/^www\./, ''),
    story.author,
    story.alsoOn.length ? `also on ${story.alsoOn.map((a) => a.sourceLabel).join(' and ')}` : null,
    story.tags[0],
  ].filter(Boolean).join(', '));
</script>

<div class="notes">
  <p class="said">
    {#if why}<span class="tracks" title={why.why}>Tracks {why.names.join(', ')}{#if why.evidence?.notes}{' '}({why.evidence.notes} {plural(why.evidence.notes, 'note')} already){/if}</span>{/if}
    {#if kept}<span class="mark">In graph</span>{/if}
    {#if read}<span class="mark faint">Read</span>{/if}
    <span>{said}</span>
  </p>
  <p class="ways">
    {#if note}<a class="noted" href={note} aria-label="Read the daydream note on: {story.title}">Daydream note</a>{/if}
    <a href="/news/{story.source}/{story.id}" aria-label="Read and summarise: {story.title}">Summary</a>
    <a href={story.discussionUrl} target="_blank" rel="noopener" aria-label="Open comments for: {story.title}">{story.commentCount ? `${full(story.commentCount)} ${plural(story.commentCount, 'comment')}` : 'Comments'} <span aria-hidden="true">↗</span></a>
  </p>
</div>

<style>
  .notes { display: flex; align-items: baseline; justify-content: space-between; gap: 4px 24px; min-width: 0; font-size: var(--fs-body-sm); line-height: 1.4; color: var(--p-soft); }
  p { margin: 0; }
  .said { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .said > span { margin-inline-end: 10px; }
  .tracks { color: var(--tracks); font-weight: 600; }
  .mark { padding: 1px 6px; border: 1px solid currentColor; font-family: var(--font-mono); font-size: var(--fs-label-xs); }
  .faint { opacity: 0.8; }
  /* Above the link that covers the whole line. */
  .ways { position: relative; z-index: 2; flex: none; display: flex; gap: 18px; }
  .ways a { color: var(--p-text); text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 0.2em; }
  .ways a:hover { text-decoration-thickness: 3px; }
  .ways .noted { color: var(--tracks); font-weight: 600; }
  @media (max-width: 820px) {
    .notes { gap: 14px; }
    .tracks { display: block; overflow: hidden; text-overflow: ellipsis; }
    .ways { gap: 14px; }
    .ways a { padding-block: 9px; }
  }
</style>
