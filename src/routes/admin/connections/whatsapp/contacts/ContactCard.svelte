<script lang="ts">
  // One person: a compact row that opens into their settings. People only
  // seen in a group get one-click "make a guest / trust / block" buttons.
  import type { PageData } from './$types';
  import { enhance } from '$app/forms';
  import { untrack } from 'svelte';
  import Segmented from '$lib/components/whatsapp-contacts/Segmented.svelte';
  import { LENGTH } from '$lib/components/whatsapp-contacts/group-guide';

  type Contact = PageData['contacts'][number];
  type Cap = PageData['capabilities'][number];
  let { c, capabilities, open = false }: { c: Contact; capabilities: Cap[]; open?: boolean } = $props();

  const TIERS = [
    { value: 'trusted', label: 'Trusted', help: 'Answered in DMs and groups, with the capabilities you tick below.' },
    { value: 'guest', label: 'Guest', help: 'Answered in DMs and groups: web, news and charts only.' },
    { value: 'unlisted', label: 'Unlisted', help: 'Seen in a group. Answered there; DMs ignored.' },
    { value: 'blocked', label: 'Blocked', help: 'Never answered, anywhere.' },
  ];

  let expanded = $state(untrack(() => open));
  let tier = $state(untrack(() => c.tier as string));
  let replyLength = $state(untrack(() => c.replyLength as string));
  const level = $derived(tier === 'trusted' ? 'trusted' : tier === 'guest' || tier === 'unlisted' ? 'guest' : null);
  const name = $derived(c.alias || c.pushName || `+${c.number}`);

  function allowed(cap: Cap): boolean {
    return level === 'trusted' || (level === 'guest' && cap.minLevel === 'guest');
  }
  function when(iso: string | null): string {
    if (!iso) return 'never';
    return new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }
  const keep = () => async ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) => {
    await update({ reset: false });
  };
</script>

<article class="person" class:open={expanded}>
  <div class="head">
    <button type="button" class="toggle" aria-expanded={expanded} onclick={() => (expanded = !expanded)}>
      <span class="avatar" aria-hidden="true">{name.replace(/^\+/, '').slice(0, 1).toUpperCase()}</span>
      <span class="who">
        <strong>{name}</strong>
        <span class="meta">+{c.number}{c.pushName && c.alias ? ` · “${c.pushName}”` : ''} · seen {when(c.lastSeenAt)}{c.lastSeenGroup ? ` in ${c.lastSeenGroup}` : ''}</span>
      </span>
      <span class="pill t-{c.tier}">{TIERS.find((t) => t.value === c.tier)?.label}</span>
      {#if c.readOnly}<span class="pill ro">Read-only</span>{/if}
      <svg class="chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" /></svg>
    </button>
    {#if c.tier === 'unlisted' && !expanded}
      <form method="POST" action="?/saveContact" use:enhance={keep} class="quick">
        <input type="hidden" name="number" value={c.number} />
        <input type="hidden" name="prevTier" value={c.tier} />
        <input type="hidden" name="alias" value={c.alias} />
        <input type="hidden" name="neverShare" value={c.neverShare} />
        <input type="hidden" name="persona" value={c.persona} />
        <input type="hidden" name="instructions" value={c.instructions} />
        <input type="hidden" name="replyLength" value={c.replyLength} />
        {#if c.readOnly}<input type="hidden" name="readOnly" value="on" />{/if}
        <button class="row-link" type="submit" name="tier" value="guest">Make guest</button>
        <button class="row-link" type="submit" name="tier" value="trusted">Trust</button>
        <button class="row-link danger" type="submit" name="tier" value="blocked">Block</button>
      </form>
    {/if}
  </div>

  {#if expanded}
    <form method="POST" action="?/saveContact" use:enhance={keep} class="body">
      <input type="hidden" name="number" value={c.number} />
      <input type="hidden" name="prevTier" value={c.tier} />
      <div class="row">
        <label class="field">
          <span class="sr-label-tight">Name jkai uses</span>
          <input class="nm-text-input" name="alias" value={c.alias} placeholder={c.pushName ?? 'Name'} maxlength="60" />
        </label>
      </div>
      <Segmented name="tier" label="Access" options={TIERS} bind:value={tier} />
      {#if tier !== c.tier}<p class="help warn">Changing access resets the ticks below to that level's defaults when you save.</p>{/if}

      {#if level}
        <fieldset class="caps sr-grid" data-kind="tiles" style="--layout-tile-min: 15rem">
          <legend class="sr-label-tight">In their DMs, jkai may</legend>
          {#each capabilities as cap (cap.id)}
            {@const ok = allowed(cap)}
            <label class="cap" class:off={!ok} title={ok ? cap.description : 'Trusted only'}>
              <input type="checkbox" name="cap_{cap.id}" checked={ok && c.on.includes(cap.id)} disabled={!ok} />
              <span><strong>{cap.label}</strong><span>{ok ? cap.description : 'Trusted contacts only'}</span></span>
            </label>
          {/each}
        </fieldset>
      {/if}

      <label class="feat" class:on={c.readOnly}>
        <input type="checkbox" name="readOnly" checked={c.readOnly} />
        <span><strong>Read-only</strong><span>jkai can still look things up for them but writes nothing anywhere: no calendar entries, reminders, memories or files, and it won't offer to.</span></span>
      </label>

      <div class="two sr-grid" data-kind="tiles" style="--layout-tile-min: 16rem">
        <label class="field">
          <span class="sr-label-tight">Personality with them</span>
          <textarea class="nm-text-input" name="persona" rows="2" maxlength="2000" placeholder="e.g. Warm and chatty; likes a bit of banter.">{c.persona}</textarea>
        </label>
        <label class="field">
          <span class="sr-label-tight">Never share with them</span>
          <textarea class="nm-text-input" name="neverShare" rows="2" maxlength="2000" placeholder="e.g. Anything about work, or where I am.">{c.neverShare}</textarea>
        </label>
      </div>
      <label class="field">
        <span class="sr-label-tight">Instructions for their DMs</span>
        <textarea class="nm-text-input" name="instructions" rows="3" maxlength="4000" placeholder="e.g. Learning Spanish: reply in simple Spanish with English in brackets.">{c.instructions}</textarea>
      </label>
      <Segmented name="replyLength" label="Reply length" options={LENGTH} bind:value={replyLength} />
      <div class="actions">
        <button class="nm-save-btn" type="submit">Save</button>
        <button type="button" class="row-link" onclick={() => (expanded = false)}>Close</button>
        <button class="row-link danger push" type="submit" formaction="?/deleteContact" onclick={(e) => { if (!confirm(`Remove ${name}?`)) e.preventDefault(); }}>Remove</button>
      </div>
    </form>
  {/if}
</article>

<style>
  .person { border: 1px solid var(--line-hair); }
  .person.open { border-color: var(--line-strong); }
  .head { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1rem; padding-right: 0.8rem; }
  .toggle { flex: 1; min-width: 16rem; display: flex; align-items: center; gap: 0.75rem; padding: 0.6rem 0.8rem; background: none; border: 0; font: inherit; color: inherit; text-align: left; cursor: pointer; }
  .toggle:hover { background: var(--accent-tint-08); }
  .avatar { flex: none; width: 2rem; height: 2rem; border-radius: 100px; display: grid; place-items: center; background: var(--text-primary); color: var(--bg); font-family: var(--font-mono); font-size: var(--fs-label); }
  .who { display: flex; flex-direction: column; min-width: 0; margin-right: auto; }
  .who strong { font-size: var(--fs-body-sm); }
  .meta { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .pill { font-family: var(--font-mono); font-size: var(--fs-label-xs); text-transform: uppercase; letter-spacing: 0.08em; padding: 0.1rem 0.5rem; border: 1px solid var(--line-strong); border-radius: 100px; color: var(--text-secondary); }
  .pill.t-trusted { border-color: var(--success); color: var(--success); }
  .pill.t-guest { border-color: var(--accent-ink); color: var(--accent-ink); }
  .pill.t-blocked { border-color: var(--error); color: var(--error); }
  .pill.ro { border-color: var(--warn); color: var(--warn); }
  .chev { width: 1rem; height: 1rem; fill: none; stroke: var(--text-muted); stroke-width: 1.5; flex: none; }
  .open .chev { transform: rotate(180deg); }
  .quick { display: flex; gap: 0.9rem; }

  .body { display: flex; flex-direction: column; gap: 0.9rem; padding: 0.9rem 0.9rem 1rem; border-top: 1px solid var(--line-hair); }
  .row { display: flex; flex-wrap: wrap; gap: 0.75rem 1rem; }
  .field { display: flex; flex-direction: column; gap: 0.3rem; min-width: 0; flex: 1; }
  .field textarea, .field input { width: 100%; box-sizing: border-box; }
  .field textarea { resize: vertical; }
  .two { display: grid; gap: 0.75rem 1rem; }
  .help { margin: 0; font-size: var(--fs-body-sm); color: var(--text-secondary); }
  .help.warn { color: var(--warn); }

  .caps { border: 0; margin: 0; padding: 0; display: grid; gap: 0.4rem; }
  .caps legend { padding: 0; margin-bottom: 0.4rem; }
  .cap, .feat { display: flex; gap: 0.55rem; align-items: flex-start; border: 1px solid var(--line-hair); padding: 0.5rem 0.65rem; cursor: pointer; }
  .cap input, .feat input { margin-top: 0.2rem; accent-color: var(--accent-ink); }
  .cap > span, .feat > span { display: flex; flex-direction: column; gap: 0.1rem; }
  .cap strong, .feat strong { font-size: var(--fs-body-sm); }
  .cap > span > span, .feat > span > span { font-size: var(--fs-body-sm); color: var(--text-secondary); }
  .cap.off { opacity: 0.5; cursor: default; }
  .feat.on { border-color: var(--warn); }

  .actions { display: flex; gap: 1rem; align-items: center; }
  .push { margin-left: auto; }
</style>
