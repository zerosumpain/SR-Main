<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/state';

  // Ambient "what is JKai doing right now" indicator, visible on every /jkai
  // page. Polls the cheap hub-status endpoint and only appears when there's
  // actually running work — otherwise it stays out of the way.
  type Activity = { runningJobs: number; currentStep: string | null; nextRun: string | null };
  let activity = $state<Activity | null>(null);

  onMount(() => {
    let alive = true;
    const poll = async () => {
      // Skip the fetch entirely while the tab is hidden — a backgrounded PWA
      // shouldn't hit the server 3x/min; visibilitychange refreshes on return.
      if (document.visibilityState !== 'visible') return;
      try {
        const r = await fetch('/api/jkai/hub-status');
        if (!r.ok || !alive) return;
        const s = await r.json();
        activity = s.activity as Activity;
      } catch {
        /* ignore — ambient */
      }
    };
    void poll();
    const iv = setInterval(poll, 20000);
    // Also refresh when the tab regains focus (cheap, feels live).
    const onVis = () => { if (document.visibilityState === 'visible') void poll(); };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      alive = false;
      clearInterval(iv);
      document.removeEventListener('visibilitychange', onVis);
    };
  });

  // Not over the chat itself: its tabs and its board already say what is running.
  const visible = $derived(!!activity && activity.runningJobs > 0 && String(page.url.pathname) !== '/jkai');
  const label = $derived.by(() => {
    if (!activity) return '';
    const step = (activity.currentStep || 'Working').replace(/_/g, ' ');
    const n = activity.runningJobs;
    return `${step}${n > 1 ? ` · ${n} jobs` : ''}`;
  });
</script>

{#if visible}
  <a class="as" href="/jkai" title="jkai is working. Open the chat">
    <span class="as-dot"></span>
    <span class="as-label">{label}</span>
  </a>
{/if}

<style>
  .as {
    position: fixed;
    /* Hung under the bar: the middle of the bar holds links. */
    top: calc(env(safe-area-inset-top) + var(--site-nav-height) + 10px);
    left: 50%;
    transform: translateX(-50%);
    /* Under the bar's own menus. */
    z-index: 55;
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: min(70vw, 360px);
    padding: 5px 12px;
    background: var(--surface-elevated, var(--bg));
    border: 1px solid var(--line-strong);
    border-radius: 100px;
    box-shadow: var(--elev-pop);
    text-decoration: none;
    color: var(--text-muted);
    font-size: var(--fs-label);
  }
  .as-label::first-letter { text-transform: uppercase; }
  /* On a phone the header has no room to spare, so it sits over the tab bar. */
  @media (max-width: 799px) {
    .as { top: auto; bottom: calc(66px + env(safe-area-inset-bottom)); }
  }
  .as-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--accent-ink, var(--accent));
    flex-shrink: 0;
    animation: as-pulse 1.4s ease-in-out infinite;
  }
  .as-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  @keyframes as-pulse {
    0%, 100% { opacity: 1; }
    50% { opacity: 0.35; }
  }
  @media (prefers-reduced-motion: reduce) {
    .as-dot { animation: none; }
  }
</style>
