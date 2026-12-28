<script lang="ts">
  /**
   * What is being thought over now, and the questions from his chats still open.
   * SR-Jkai-Core does the thinking and answers `/api/jkai/thinking` at this same
   * address, so the browser asks it. `open` is what this page could read for
   * itself, and is all there is when Core does not answer.
   */
  import { onMount } from 'svelte';
  import { ago } from '$lib/daydream/format';
  import type { Mulling } from '$lib/daydream/mulling.server';

  let { open }: { open: Mulling[] } = $props();

  interface Job {
    id: string;
    kind: 'asked' | 'idea' | 'again';
    title: string;
    status: 'running' | 'queued' | 'waiting';
    step?: string;
    at?: number;
    of?: number;
    href: string;
  }
  const KINDS = { asked: 'You asked', idea: 'An idea of daydream’s', again: 'Another look' };
  const EVERY_MS = 30_000;

  let jobs = $state.raw<Job[]>([]);

  const where = (j: Job) => (j.status === 'waiting' ? 'waiting for your answer' : j.status === 'queued' ? 'next in line' : j.step ? `step ${j.at} of ${j.of}, ${j.step.toLowerCase()}` : 'working on it');

  async function read() {
    const res = await fetch('/api/jkai/thinking').catch(() => null);
    const next = res?.ok ? ((await res.json().catch(() => null)) as { now?: Job[] } | null) : null;
    if (Array.isArray(next?.now)) jobs = next.now;
  }
  onMount(() => {
    void read();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void read();
    }, EVERY_MS);
    return () => clearInterval(timer);
  });
</script>

{#if jobs.length || open.length}
  <section class="band" aria-labelledby="mulling">
    <div class="inner">
      {#if jobs.length}
        <h2 id={open.length ? undefined : 'mulling'}>Thinking about now</h2>
        <ul>
          {#each jobs as j (j.id)}
            <li><a href={j.href}>{j.title}</a><span>{KINDS[j.kind] ?? 'Thinking'}: {where(j)}.</span></li>
          {/each}
        </ul>
      {/if}
      {#if open.length}
        <h2 id="mulling">Still turning over</h2>
        <ul>
          {#each open as m (m.id)}
            <li>
              <a href={m.href}>{m.question}</a>
              <span>{m.looks === 0 ? `From a chat ${ago(m.since)}. Not looked at again yet.` : `Looked at again ${m.looks === 1 ? 'once' : `${m.looks} times`}${m.found ? `, and ${m.found === 1 ? 'one better idea is' : `${m.found} better ideas are`} in the chat` : ''}.`}</span>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  </section>
{/if}

<style>
  .band {
    --band-y-section: 28px;
  }
  h2 {
    margin: 0;
    padding-bottom: 10px;
    border-bottom: 1px solid var(--line-strong);
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-xs);
    line-height: 1.2;
    letter-spacing: var(--tracking-display);
  }
  ul + h2 {
    margin-top: 24px;
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: grid;
    gap: 4px;
    padding: 12px 0;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }
  li + li {
    border-top: 1px solid var(--line);
  }
  a {
    color: inherit;
    font-weight: 600;
  }
  span {
    color: var(--muted);
  }
</style>
