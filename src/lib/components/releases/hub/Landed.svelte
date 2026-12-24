<script lang="ts">
  // The container on the hook: the newest release of all, whatever the filters
  // say, coming down over the yard it is about to join.
  import type { LatestRelease } from '$lib/releases/console';

  let { latest, now }: { latest: LatestRelease; now: string } = $props();

  const ago = $derived.by(() => {
    const mins = Math.max(0, Math.round((Date.parse(now) - Date.parse(latest.deployedAt)) / 60_000));
    if (mins < 2) return 'just now';
    if (mins < 60) return `${mins} minutes ago`;
    const hours = Math.round(mins / 60);
    if (hours < 48) return hours === 1 ? 'an hour ago' : `${hours} hours ago`;
    return `${Math.round(hours / 24)} days ago`;
  });
</script>

<div class="hook">
  <a class="box" href="/releases?q={encodeURIComponent(latest.version)}#release-log">
    <span class="when">Landed {ago}</span>
    <strong>{latest.title}</strong>
    <span class="id">{#if latest.repo}{latest.repo.split('/').pop()},{' '}{/if}{latest.version}</span>
  </a>
</div>

<style>
  /* It hangs from the crane's beam (ReleasesHub draws it) by two cables, out of a trolley. */
  .hook { position: relative; padding-top: 40px; }
  .hook::before { content: ''; position: absolute; inset: 0 14% calc(100% - 40px); border-inline: 3px solid var(--p-text); background: linear-gradient(var(--p-text) 0 0) 50% 0 / calc(100% + 26px) 10px no-repeat; }
  .box {
    position: relative; display: grid; gap: 8px; align-content: center; min-height: 128px; padding: 16px 30px 18px;
    background: var(--c-orange); color: var(--c-ink); text-decoration: none;
    border-block: 6px solid var(--c-burnt);
  }
  /* The doors' ribs, at either end. */
  .box::before, .box::after { content: ''; position: absolute; inset: 0 auto 0 0; width: 14px; border-inline: 4px solid var(--c-burnt); }
  .box::after { inset: 0 0 0 auto; }
  strong { font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: clamp(1.375rem, 2vw, 1.875rem); line-height: 1; letter-spacing: var(--tracking-heading); text-wrap: balance; overflow-wrap: anywhere; }
  .when { font-size: var(--fs-body-sm); font-weight: 700; }
  .id { font-family: var(--font-mono); font-size: var(--fs-label-xs); }
  .box:hover strong { text-decoration: underline; text-decoration-thickness: 3px; text-underline-offset: 0.12em; }
  .box:focus-visible { outline: 4px solid var(--p-text); outline-offset: 4px; }
  @media (prefers-reduced-motion: no-preference) {
    .hook { animation: along 1s cubic-bezier(0.2, 0.9, 0.3, 1) both; }
    @keyframes along { from { transform: translateX(70px); } }
  }
</style>
