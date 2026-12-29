<script lang="ts">
  // The top of the page: what is going on, what to open first, the headlines, and
  // what people are saying about them ($lib/news/brief has how it is written).
  import type { DeskBrief } from '$lib/news/desk';
  import type { Pulse } from '$lib/news/pulse';
  import type { NewsStory } from '$lib/news/types';
  import { MOOD_SAID, speedSaid } from '$lib/news/words';
  import { full, plural } from '$lib/now/maths';

  interface Props {
    brief: DeskBrief;
    pulses: Record<string, Pulse>;
    read: Set<string>;
    onread: (story: NewsStory) => void;
  }
  let { brief, pulses, read, onread }: Props = $props();

  const by = $derived(new Map(brief.stories.map((s) => [s.key, s])));
  const written = $derived(brief.at && new Date(brief.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' }));
  const firsts = $derived(brief.first.flatMap((f) => { const story = by.get(f.key); return story ? [{ ...f, story }] : []; }));
  const headlines = $derived(brief.headlines.flatMap((h) => { const story = by.get(h.key); return story ? [{ ...h, story }] : []; }));
  const threads = $derived(brief.threads.flatMap((t) => { const story = by.get(t.key); return story ? [{ ...t, story }] : []; }));
</script>

{#snippet to(story: NewsStory, words: string)}
  <a href={story.url} target="_blank" rel="noopener" onclick={() => onread(story)} onauxclick={(e) => { if (e.button === 1) onread(story); }}>{words}</a>
{/snippet}

<section class="poster top" data-ground="petrol" aria-labelledby="news-title">
  <p class="label">{written ? `News, written at ${written}` : 'News'}</p>
  <h1 class="title" id="news-title">Read first. Decide what lasts.</h1>
  <p class="lede">
    {#if brief.lede}{brief.lede}
    {:else}The summary is written at 06:45, 12:15 and 17:15. Until the next one, these are the biggest stories as their own headlines put them.{/if}
  </p>

  <div class="parts">
    {#if firsts.length}
      <section aria-labelledby="first-title">
        <h2 id="first-title">Look here first</h2>
        <ol class="firsts">
          {#each firsts as f, i (f.key)}
            <li><b aria-hidden="true">{i + 1}</b><div><h3>{@render to(f.story, f.story.title)}</h3><p>{f.why}</p><p class="ways"><span>{f.story.sourceLabel}</span><a href="/news/{f.story.source}/{f.story.id}" aria-label="Read and summarise: {f.story.title}">Summary</a></p></div></li>
          {/each}
        </ol>
      </section>
    {/if}
    {#if headlines.length}
      <section aria-labelledby="headlines-title">
        <h2 id="headlines-title">The headlines</h2>
        <ul>
          {#each headlines as h (h.key)}
            {@const speed = speedSaid(pulses[h.key])}
            <li class:done={read.has(h.key)}><h3>{@render to(h.story, h.line)}</h3><p>{h.story.sourceLabel}{#if speed}, {speed}{/if}{#if read.has(h.key)}, read{/if}</p></li>
          {/each}
        </ul>
      </section>
    {/if}
    {#if threads.length}
      <section aria-labelledby="saying-title">
        <h2 id="saying-title">What people are saying</h2>
        {#if brief.overall}<p class="overall">{brief.overall}</p>{/if}
        <ul>
          {#each threads as t (t.key)}
            <li>
              <h3><span class="mood {t.mood}">{MOOD_SAID[t.mood]}</span> {t.story.title}</h3>
              <p>{t.says}</p>
              <p class="ways"><a href={t.story.discussionUrl} target="_blank" rel="noopener">Top {t.read} of {full(t.of)} {plural(t.of, 'comment')} read <span aria-hidden="true">↗</span></a></p>
            </li>
          {/each}
        </ul>
      </section>
    {/if}
  </div>
</section>

<style>
  .top { --pad: var(--gutter); container-type: inline-size; padding: clamp(20px, 2.6vw, 44px) var(--pad) clamp(26px, 3vw, 52px); }
  /* The page's name. What it has to say is the summary, and that is the big one. */
  .title { --title: var(--fs-display-xs); margin-top: 6px; }
  .lede { margin: clamp(14px, 1.6vw, 24px) 0 0; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: clamp(1.375rem, 2.7cqi, 2.75rem); line-height: 1.16; letter-spacing: var(--tracking-title); color: var(--p-text); text-wrap: pretty; }
  .parts { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 340px), 1fr)); gap: clamp(26px, 3cqi, 56px); margin-top: clamp(24px, 2.8vw, 44px); }
  h2 { margin: 0 0 4px; padding-bottom: 10px; border-bottom: 3px solid var(--p-text); font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-display-xs); line-height: 1.1; }
  ol, ul { margin: 0; padding: 0; list-style: none; }
  li { padding: 12px 0; border-bottom: 1px solid var(--p-line); }
  li p, .overall { margin: 4px 0 0; font-size: var(--fs-body); line-height: 1.42; color: var(--p-soft); }
  .overall { margin: 12px 0 2px; font-size: var(--fs-body-lg); color: var(--p-text); }
  h3 { margin: 0; font-family: var(--font-body); font-size: var(--fs-body-lg); font-weight: 700; line-height: 1.3; letter-spacing: 0; text-transform: none; overflow-wrap: anywhere; }
  a { color: inherit; text-decoration: none; }
  a:hover, .ways a { text-decoration: underline; text-underline-offset: 0.2em; }
  .done { opacity: 0.72; }
  .firsts li { display: flex; gap: 16px; }
  /* The same disc as on the field below, so a 2 here is the 2 there. */
  .firsts b { flex: none; display: grid; place-items: center; width: 34px; height: 34px; border-radius: 50%; background: var(--p-mark); color: var(--c-ink); font-family: var(--font-display); font-size: var(--fs-body-lg); }
  .firsts p { color: var(--p-text); }
  .ways { display: flex; flex-wrap: wrap; gap: 2px 16px; font-size: var(--fs-body-sm); }
  .firsts .ways { color: var(--p-soft); }
  .mood { display: inline-block; margin-inline-end: 6px; padding: 1px 8px; border: 1px solid currentColor; font-size: var(--fs-body-sm); font-weight: 600; }
  .mood.against { background: var(--p-mark); border-color: var(--p-mark); color: var(--c-ink); }
  .mood.agree { background: var(--p-mark2); border-color: var(--p-mark2); color: var(--c-ink); }
</style>
