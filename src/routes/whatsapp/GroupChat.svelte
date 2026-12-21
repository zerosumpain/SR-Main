<script lang="ts">
  // The first thing the owner sees of a group: what was said, how jkai is
  // coming across, and a box to try a message on the settings as they stand
  // (saved or not). Trying one sends nothing to WhatsApp and keeps nothing.
  import { deserialize } from '$app/forms';
  import type { PageData } from './$types';
  import type { GroupDraft } from '$lib/components/whatsapp-contacts/group-guide';
  import type { Rehearsal } from '$lib/integrations/whatsapp/group/rehearse.server';
  import { impression } from '$lib/integrations/whatsapp/group/habits';
  import { observations } from '$lib/components/whatsapp-contacts/group-guide';

  let {
    group,
    draft = $bindable(),
    dirty,
    guardReasons,
  }: { group: PageData['groups'][number]; draft: GroupDraft; dirty: boolean; guardReasons: PageData['guardReasons'] } = $props();

  const SHOWN = 14;
  let all = $state(false);
  let text = $state('');
  let asked = $state('');
  let busy = $state(false);
  let result = $state<Rehearsal | null>(null);
  let failed = $state('');
  let box = $state<HTMLElement>();

  // Open at the latest message, and keep a try-out in view as it is answered.
  $effect(() => {
    void [rows.length, asked, busy, result];
    if (box) box.scrollTop = box.scrollHeight;
  });

  const rows = $derived(all ? group.recent : group.recent.slice(-SHOWN));
  const look = $derived(impression(group.recent.slice(-40)));
  const notes = $derived(look ? observations(look, draft) : []);
  const reasonLabel = (r: string) => (guardReasons as Record<string, string>)[r] ?? r;
  const stopped = $derived(group.log.filter((r) => r.kind === 'blocked').slice(0, 3));

  function at(iso: string): string {
    return new Date(iso).toLocaleString('en-GB', { timeZone: 'Europe/London', weekday: 'short', hour: '2-digit', minute: '2-digit' });
  }

  async function tryIt() {
    const said = text.trim();
    const form = document.getElementById('grp-form');
    if (!said || busy || !(form instanceof HTMLFormElement)) return;
    busy = true;
    failed = '';
    result = null;
    asked = said;
    try {
      const body = new FormData(form);
      body.set('tryText', said);
      const res = await fetch('?/tryReply', { method: 'POST', body, headers: { 'x-sveltekit-action': 'true' } });
      const r = deserialize(await res.text());
      if (r.type === 'success' && r.data?.rehearsal) {
        result = r.data.rehearsal as Rehearsal;
        text = '';
      } else failed = r.type === 'failure' && typeof r.data?.error === 'string' ? r.data.error : 'That didn’t work. Try again.';
    } catch {
      failed = 'Could not reach the site. Try again.';
    } finally {
      busy = false;
    }
  }
</script>

{#if look}
  <section class="block">
    <div class="hd">
      <h3 class="sr-label-tight">How it’s coming across</h3>
      <span class="meta">last {look.replies} replies</span>
    </div>
    <dl class="nums sr-grid" data-kind="tiles" style="--layout-tile-min: 9rem">
      <div><dt>Share of the chat</dt><dd>{look.share}%</dd></div>
      <div><dt>Words a message</dt><dd>{look.words}<small>others {look.memberWords}</small></dd></div>
      <div><dt>About itself</dt><dd>{look.aboutItself}%</dd></div>
      <div><dt>Ends in an emoji</dt><dd>{look.emoji}%</dd></div>
    </dl>
    {#if notes.length}
      <ul class="notes">
        {#each notes as n (n.id)}
          <li>
            <span>{n.text}</span>
            {#if n.fix}<button type="button" class="row-link" onclick={() => (draft = n.fix!.apply(draft))}>{n.fix.label}</button>{/if}
          </li>
        {/each}
      </ul>
    {/if}
  </section>
{/if}

<section class="block">
  <div class="hd">
    <h3 class="sr-label-tight">The conversation</h3>
    {#if group.recent.length > SHOWN}
      <button type="button" class="row-link" onclick={() => (all = !all)}>{all ? 'Show less' : `Show ${group.recent.length}`}</button>
    {/if}
  </div>
  <div class="chat" bind:this={box}>
    {#each rows as r, i (i)}
      {#if r.kind === 'reaction'}
        <p class="react">jkai reacted {r.content}</p>
      {:else if r.kind !== 'blocked'}
        <div class="msg" class:me={r.role === 'jkai'}>
          <span class="who">{r.role === 'jkai' ? 'jkai' : r.speaker || 'Someone'} · {at(r.createdAt)}{r.kind === 'nudge' ? ' · spoke first' : ''}</span>
          <p>{r.content}</p>
        </div>
      {/if}
    {:else}
      <p class="help">Nothing said here yet.</p>
    {/each}

    {#if asked}
      <div class="msg try"><span class="who">You · trying it out</span><p>{asked}</p></div>
      {#if busy}
        <p class="react" role="status">jkai is thinking…</p>
      {:else if result}
        {#each result.messages as m, i (i)}
          <div class="msg me try"><span class="who">jkai would say</span><p>{m}</p></div>
        {/each}
        {#if result.poll}<p class="react">It would start a poll: {result.poll}</p>{/if}
        {#if result.react}<p class="react">It would react {result.react}</p>{/if}
        {#if result.search}<p class="react">It would search the web for “{result.search}”, then answer.</p>{/if}
        {#if !result.messages.length && !result.react && !result.search && !result.poll}<p class="react">It would say nothing.</p>{/if}
        {#if result.stopped.length}<p class="react bad">The safety check would stop this: {result.stopped.join('; ')}.</p>{/if}
      {/if}
    {/if}
  </div>

  <div class="trybox">
    <label class="field">
      <span class="sr-label-tight">Try a message</span>
      <input
        class="nm-text-input"
        maxlength="1000"
        bind:value={text}
        placeholder="Say something as if you were in the group"
        onkeydown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            void tryIt();
          }
        }}
      />
    </label>
    <button type="button" class="nm-save-btn" disabled={busy || !text.trim()} onclick={tryIt}>Try it</button>
  </div>
  {#if failed}<p class="bad" role="alert">{failed}</p>{/if}
  <p class="help">Only you see this. Nothing goes to the group{dirty ? ', and it uses your unsaved changes' : ''}.</p>
</section>

{#if stopped.length}
  <section class="block">
    <h3 class="sr-label-tight">Stopped before sending</h3>
    {#each stopped as r (r.id)}
      <div class="stopped">
        <span class="meta">{at(r.createdAt)} · {(r.meta?.reasons ?? []).map(reasonLabel).join('; ') || 'refused'}</span>
        <p>{r.content}</p>
      </div>
    {/each}
  </section>
{/if}

<style>
  .block { display: flex; flex-direction: column; gap: 0.7rem; padding-bottom: 1.1rem; border-bottom: 1px solid var(--line-hair); }
  .hd { display: flex; justify-content: space-between; align-items: baseline; gap: 1rem; }
  h3 { margin: 0; }
  .meta { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-muted); }
  .help { margin: 0; font-size: var(--fs-body-sm); color: var(--text-secondary); }
  .bad { margin: 0; color: var(--error); font-size: var(--fs-body-sm); }
  .nums { margin: 0; display: grid; gap: 0.6rem 1.25rem; }
  .nums dt { font-size: var(--fs-body-sm); color: var(--text-secondary); }
  .nums dd { margin: 0; font-family: var(--font-display); font-weight: 800; font-size: 1.5rem; line-height: 1.2; }
  .nums small { margin-left: 0.5rem; font-family: var(--font-mono); font-weight: 400; font-size: var(--fs-label-xs); color: var(--text-muted); }
  .notes { list-style: none; margin: 0; padding: 0; }
  .notes .row-link { color: var(--accent-ink); text-decoration: underline; text-underline-offset: 3px; }
  .notes li { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.2rem 1rem; padding: 0.45rem 0; border-top: 1px solid var(--line-hair); font-size: var(--fs-body-sm); }
  .chat { display: flex; flex-direction: column; gap: 0.55rem; max-height: 32rem; overflow-y: auto; }
  .msg { align-self: flex-start; max-width: min(34rem, 88%); padding: 0.5rem 0.7rem; border: 1px solid var(--line-strong); }
  .msg.me { align-self: flex-end; background: var(--accent-tint-08); border-color: var(--accent); }
  .msg.try { border-style: dashed; }
  .msg p { margin: 0.15rem 0 0; font-size: var(--fs-body-sm); line-height: 1.5; white-space: pre-wrap; overflow-wrap: anywhere; }
  .who { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-muted); }
  .react { margin: 0; font-size: var(--fs-body-sm); color: var(--text-muted); text-align: right; }
  .trybox { display: flex; gap: 0.6rem; align-items: flex-end; }
  .field { flex: 1; display: flex; flex-direction: column; gap: 0.3rem; min-width: 0; }
  .field input { width: 100%; box-sizing: border-box; }
  .nm-save-btn:disabled { opacity: 0.45; cursor: default; }
  .stopped p { margin: 0.15rem 0 0; font-size: var(--fs-body-sm); color: var(--text-secondary); overflow-wrap: anywhere; }
</style>
