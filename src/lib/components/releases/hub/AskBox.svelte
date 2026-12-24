<script lang="ts">
  // Ask for a change to anything, in his own words. It goes straight in line for
  // Claude Code: writing it down is the yes.
  import type { DeskAct } from './desk-act';

  let { busy, act }: { busy: boolean; act: (what: DeskAct) => Promise<boolean> } = $props();
  let text = $state('');
  let sending = $state(false);

  async function send(e: SubmitEvent) {
    e.preventDefault();
    if (!text.trim() || busy) return;
    sending = true;
    // Kept in the box if it could not be saved.
    if (await act({ action: 'ask', text })) text = '';
    sending = false;
  }
</script>

<form class="ask" onsubmit={send}>
  <label for="ask">What should change?</label>
  <textarea id="ask" class="text-input" rows="2" readonly={sending} placeholder="Any page, app or repository. The first line becomes its name." bind:value={text}></textarea>
  <button type="submit" class="cta" disabled={busy || !text.trim()}>{sending ? 'Sending…' : 'Ask for it'}</button>
</form>

<style>
  .ask { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: end; gap: 8px 14px; margin-bottom: clamp(32px, 4vw, 56px); }
  label { grid-column: 1 / -1; font-size: var(--fs-body-lg); font-weight: 700; }
  textarea { width: 100%; font-family: var(--font-body); font-size: var(--fs-body); resize: vertical; field-sizing: content; max-height: 50vh; }
  @media (max-width: 640px) { .ask { grid-template-columns: minmax(0, 1fr); } .cta { justify-self: start; min-height: 44px; } }
</style>
