<script lang="ts">
  // PermissionPrompt — the moment a phone asks. A drawn iPhone shows the system prompt for
  // each permission in the manifest in turn, with what the app uses it for as the reason.
  // Answering either way moves to the next one; nothing is recorded, it's a demonstration.
  // The drawing is SVG; the prompt's words and buttons are real HTML laid over it, so they
  // stay legible and reachable by keyboard.
  import PermIcon from './PermIcon.svelte';

  interface Props { items: Array<{ key: string; name: string; why: string }> }
  let { items }: Props = $props();

  let i = $state(0);
  let answers = $state<Record<string, 'allow' | 'deny'>>({});
  const cur = $derived(items[i % items.length]);
  function answer(a: 'allow' | 'deny') {
    answers = { ...answers, [cur.key]: a };
    i = (i + 1) % items.length;
  }
</script>

<div class="pp">
  <div class="device">
    <svg viewBox="0 0 420 640" aria-hidden="true">
      <rect width="420" height="700" rx="54" fill="var(--c-ink)" /><rect x="18" y="18" width="384" height="700" rx="38" fill="var(--c-petrol)" /><rect x="160" y="34" width="100" height="28" rx="14" fill="var(--c-ink)" />
      {#each Array(20) as _, n (n)}<rect x={50 + (n % 4) * 84} y={96 + Math.floor(n / 4) * 112} width="68" height="68" rx="14" fill="var(--c-deep)" />{/each}
    </svg>
    {#key i}
      <div class="ask" data-ground="cream" role="dialog" aria-label="Permission prompt">
        <span class="ic"><PermIcon name={cur.key} /></span>
        <b>Allow the app {cur.name}?</b>
        <p>It needs this to {cur.why}.</p>
        <div class="bt"><button onclick={() => answer('deny')}>Don’t allow</button><button class="ok" onclick={() => answer('allow')}>Allow</button></div>
      </div>
    {/key}
  </div>
  <ol aria-label="Permissions">
    {#each items as it, n (it.key)}
      <li><button class:on={n === i % items.length} data-a={answers[it.key]} onclick={() => (i = n)} aria-label={it.name} title={it.name}><PermIcon name={it.key} /></button></li>
    {/each}
  </ol>
</div>

<style>
  .pp { display: grid; justify-items: center; gap: 22px; }
  .device { position: relative; width: min(420px, 100%); height: 600px; overflow: hidden; }
  .device svg { display: block; width: 100%; }
  .ask { position: absolute; inset: 120px 34px auto; border-radius: var(--radius-card); display: grid; justify-items: center; gap: 12px; padding-top: 28px; text-align: center; animation: pop 0.5s cubic-bezier(0.3, 1.4, 0.6, 1) both; }
  @keyframes pop { from { opacity: 0; transform: scale(1.12); } }
  .ic { width: 84px; height: 84px; }
  .ask b { padding-inline: 24px; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-display-xs); line-height: 1.1; letter-spacing: -0.03em; }
  .ask p { margin: 0; padding-inline: 24px; min-height: 4.2em; font-size: var(--fs-body); line-height: 1.4; }
  .bt { width: 100%; display: flex; border-top: 4px solid var(--p-text); }
  .bt button { flex: 1; min-height: 58px; border: 0; background: none; color: inherit; font: inherit; font-size: var(--fs-body); font-weight: 600; cursor: pointer; }
  .bt .ok, .bt button:hover { background: var(--p-text); color: var(--p-ground); }
  .bt .ok:hover { background: var(--p-mark); }
  ol { list-style: none; margin: 0; padding: 0; display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; }
  li button { width: 48px; height: 48px; box-sizing: border-box; padding: 9px; border: 0; background: none; cursor: pointer; opacity: 0.55; }
  li button.on, li button:hover, li button[data-a] { opacity: 1; }
  li button.on { background: var(--p-line); }
  li button[data-a='allow'] { box-shadow: none; border-bottom: 6px solid var(--p-mark); }
  li button[data-a='deny'] { border-bottom: 6px solid var(--p-text); }
</style>
