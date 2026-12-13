<script lang="ts">
  // The TV's stage: one 16:9 box as large as the screen allows, every size
  // inside it in `cqw` (the shape of games/screen/TableScreen), on ink, with
  // the screen kept awake while it is open. sr. tv pages render inside it.
  import { onMount, type Snippet } from 'svelte';

  /**
   * `art`: the painting behind the stage (a path under static/tv-art), or none.
   * `quiet` dims it further, for a game board that needs the attention.
   */
  let { children, art = null, quiet = false }: { children: Snippet; art?: string | null; quiet?: boolean } = $props();

  let lock: { release(): Promise<void> } | null = null;

  async function keepAwake() {
    try {
      const wl = (navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock;
      if (wl && document.visibilityState === 'visible') lock = await wl.request('screen');
    } catch {
      /* the Android shell keeps the screen on itself */
    }
  }

  onMount(() => {
    void keepAwake();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void keepAwake();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      void lock?.release().catch(() => {});
      lock = null;
    };
  });
</script>

<div class="tv-screen sr-dark">
  {#if art}<div class="tv-art" class:tv-art-quiet={quiet} style="background-image: url({art})" aria-hidden="true"></div>{/if}
  <div class="tv-stage">
    {@render children()}
  </div>
</div>

<style>
  /* The site's own night (.sr-dark): browns and creams, the night accent. The app's pixel SR stays as the logo. Behind
     everything, a generated painting (static/tv-art, made by
     scripts/tv-art.mjs), dimmed under a wash so it is a mood, not a picture. */
  .tv-screen {
    /* The night palette comes from .sr-dark (sr-tokens.css), so the studio's
       dark accent reaches the TV too; two TV names map onto it. */
    --tv-surface: var(--surface-card);
    --tv-ink-2: var(--text-secondary);
    position: fixed;
    inset: 0;
    display: grid;
    place-items: center;
    background: var(--chrome-bg);
    color: var(--chrome-ink);
    overflow: hidden;
  }
  .tv-art {
    position: absolute;
    inset: 0;
    background-size: cover;
    background-position: center;
    opacity: 0.45;
    filter: saturate(0.9);
    transition: opacity 1.2s ease;
  }
  /* Darker where the words are: the left and the top, where the menu reads. */
  .tv-art::after {
    content: '';
    position: absolute;
    inset: 0;
    background:
      linear-gradient(
        90deg,
        color-mix(in srgb, var(--chrome-bg) 85%, transparent) 0%,
        color-mix(in srgb, var(--chrome-bg) 35%, transparent) 55%,
        color-mix(in srgb, var(--chrome-bg) 15%, transparent) 100%
      ),
      linear-gradient(0deg, color-mix(in srgb, var(--chrome-bg) 60%, transparent) 0%, transparent 40%);
  }
  .tv-art.tv-art-quiet {
    opacity: 0.12;
  }
  .tv-stage {
    position: relative;
    width: min(100vw, calc(100vh * 16 / 9));
    aspect-ratio: 16 / 9;
    container-type: size;
    font-family: var(--font-body);
  }
  /* Every control on the TV is a button with a ring you can see from the sofa. */
  .tv-stage :global([data-tv]) {
    outline: none;
    transition: transform 140ms ease, border-color 140ms ease, background 140ms ease;
  }
  .tv-stage :global([data-tv]:focus-visible),
  .tv-stage :global([data-tv]:focus) {
    border-color: var(--accent-on-dark) !important;
    background: var(--on-ink-08);
    transform: scale(1.04);
  }
</style>
