<script lang="ts">
  // One group's safety: checks computed against the live system on this page
  // load, the outbound guard's blocked terms, the exact prompt the next reply
  // would read, and a log of what jkai sent or was stopped from sending.
  import type { PageData } from './$types';
  import type { GroupTuning } from '$lib/integrations/whatsapp/group/tuning';

  type Group = PageData['groups'][number];
  let {
    group,
    tuning = $bindable(),
    preview,
    needs,
    guardReasons,
  }: {
    group: Group;
    tuning: GroupTuning;
    preview: { system: string; user: string };
    needs: PageData['needs'];
    guardReasons: PageData['guardReasons'];
  } = $props();

  const passed = $derived(group.safety.filter((c) => c.ok === true).length);
  const failed = $derived(group.safety.filter((c) => c.ok === false));
  const needLabel = $derived(Object.fromEntries(needs.map((n) => [n.id, n.label])) as Record<string, string>);
  const reasonLabel = (r: string) => (guardReasons as Record<string, string>)[r] ?? r;
  const refused = $derived(group.log.filter((r) => r.kind === 'blocked').length);
  const rewritten = $derived(group.log.filter((r) => r.meta?.guard === 'rewritten').length);
  const chars = $derived(preview.system.length + preview.user.length);

  const TERM_EXAMPLES = ['Your home street', 'Your workplace', 'A surname', 'A child’s school'];
  function addTerm(t: string) {
    const cur = tuning.blockedTerms.trim();
    tuning.blockedTerms = cur ? `${cur}\n${t}` : t;
  }
  function when(iso: string): string {
    return new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }
</script>

<div class="safety">
  <section class="block">
    <div class="hd">
      <h3 class="sr-label-tight">What this group can reach</h3>
      <span class="score" class:bad={failed.length > 0}>{passed} of {group.safety.length} checks pass</span>
    </div>
    <p class="help">Checked against the running system each time this page loads, not taken from the settings.</p>
    <ul class="checks">
      {#each group.safety as c (c.id)}
        <li class:fail={c.ok === false} class:unknown={c.ok === null}>
          <span class="mark" aria-label={c.ok === true ? 'passes' : c.ok === false ? 'fails' : 'not checked'}>
            {#if c.ok === true}
              <svg viewBox="0 0 16 16"><path d="M3 8.5l3 3 7-7" /></svg>
            {:else if c.ok === false}
              <svg viewBox="0 0 16 16"><path d="M4 4l8 8M12 4l-8 8" /></svg>
            {:else}
              <svg viewBox="0 0 16 16"><path d="M4 8h8" /></svg>
            {/if}
          </span>
          <div>
            <strong>{c.label}</strong>
            <p>{c.detail}</p>
          </div>
          <span class="basis">{c.basis === 'live' ? 'Checked now' : 'Every release'}</span>
        </li>
      {/each}
    </ul>
  </section>

  <section class="block">
    <label class="field">
      <span class="sr-label-tight">Never send in this group</span>
      <span class="help">Words or phrases the guard refuses outright, even if someone in the group says them first. One per line. Unlike “never mention”, which asks the model, this is a hard stop.</span>
      <textarea class="nm-text-input" rows="3" maxlength="3200" bind:value={tuning.blockedTerms} placeholder="One per line"></textarea>
    </label>
    <div class="ex">
      <span class="ex-hd">Ideas</span>
      {#each TERM_EXAMPLES as e (e)}<button type="button" class="ex-chip" onclick={() => addTerm(e)}>{e}</button>{/each}
    </div>
    <p class="help">Always refused as well: phone numbers and email addresses nobody in the group wrote, your instructions and never-mention list recited back, anything shaped like a key or password, and IP addresses or internal server names. A refused reply is rewritten once; if the rewrite fails too, nothing is sent.</p>
  </section>

  <section class="block">
    <div class="hd">
      <h3 class="sr-label-tight">What it sent, and what it was stopped from sending</h3>
      <span class="meta">last {group.log.length} · {rewritten} rewritten · {refused} not sent</span>
    </div>
    {#if group.log.length}
      <ol class="log">
        {#each group.log as r (r.id)}
          <li class:blocked={r.kind === 'blocked'}>
            <div class="log-hd">
              <span class="t">{when(r.createdAt)}</span>
              {#if r.kind === 'blocked'}
                <span class="tag bad">Not sent</span>
              {:else if r.meta?.guard === 'rewritten'}
                <span class="tag warn">Rewritten</span>
              {:else if r.meta?.guard === 'passed'}
                <span class="tag ok">Checked</span>
              {:else}
                <span class="tag">Before checks</span>
              {/if}
              {#if r.meta?.unprompted}<span class="tag">Unprompted: {r.meta.unprompted}</span>{/if}
              {#if r.meta?.need}<span class="tag ink">{needLabel[r.meta.need] ?? r.meta.need}</span>{/if}
              {#if r.meta?.memory}<span class="t">{r.meta.memory.notesUsed} of {r.meta.memory.notes} notes</span>{/if}
              {#if r.meta?.searched}<span class="t">searched</span>{/if}
            </div>
            <p class="content">{r.content}</p>
            {#if r.meta?.reasons?.length}
              <p class="why">{r.meta.reasons.map(reasonLabel).join('; ')}{#if r.meta.detail?.length}{' '}({[...new Set(r.meta.detail)].join(', ')}){/if}</p>
            {/if}
          </li>
        {/each}
      </ol>
    {:else}
      <p class="help">Nothing yet.</p>
    {/if}
  </section>

  <details class="block">
    <summary class="sr-label-tight">Everything the next reply would read ({Math.round(chars / 100) / 10}k characters)</summary>
    <p class="help">Built by the same code the engine uses, with your unsaved changes. Nothing outside this box reaches the model.</p>
    <span class="sr-label-tight">Instructions</span>
    <pre class="prompt">{preview.system}</pre>
    <span class="sr-label-tight">The conversation</span>
    <pre class="prompt">{preview.user}</pre>
  </details>
</div>

<style>
  .safety { display: flex; flex-direction: column; gap: 1.1rem; }
  .block { display: flex; flex-direction: column; gap: 0.55rem; padding-bottom: 1.1rem; border-bottom: 1px solid var(--line-hair); min-width: 0; }
  .block h3 { margin: 0; }
  .hd { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 0.5rem; }
  .help { margin: 0; font-size: var(--fs-body-sm); color: var(--text-secondary); }
  .meta { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.08em; }
  .score { font-family: var(--font-mono); font-size: var(--fs-label-xs); text-transform: uppercase; letter-spacing: 0.08em; color: var(--success); }
  .score.bad { color: var(--error); }

  .checks { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
  .checks li { display: grid; grid-template-columns: 1.4rem 1fr auto; gap: 0.6rem; align-items: start; padding: 0.55rem 0; border-bottom: 1px solid var(--line-hair); }
  .checks li:last-child { border-bottom: 0; }
  .checks strong { font-size: var(--fs-body-sm); }
  .checks p { margin: 0.15rem 0 0; font-size: var(--fs-body-sm); color: var(--text-secondary); }
  .mark { width: 1.1rem; height: 1.1rem; border-radius: 100px; display: grid; place-items: center; margin-top: 0.1rem; background: var(--success); }
  .mark svg { width: 0.75rem; height: 0.75rem; fill: none; stroke: var(--bg); stroke-width: 2; }
  .fail .mark { background: var(--error); }
  .unknown .mark { background: var(--text-ghost); }
  .fail strong { color: var(--error); }
  .basis { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-ghost); text-transform: uppercase; letter-spacing: 0.06em; white-space: nowrap; }

  .field { display: flex; flex-direction: column; gap: 0.3rem; min-width: 0; }
  .field textarea { width: 100%; box-sizing: border-box; resize: vertical; }
  .ex { display: flex; flex-wrap: wrap; gap: 0.35rem; align-items: center; }
  .ex-hd { font-family: var(--font-mono); font-size: var(--fs-label-xs); text-transform: uppercase; letter-spacing: 0.1em; color: var(--text-ghost); }
  .ex-chip { background: none; border: 1px solid var(--line-hair); border-radius: 100px; padding: 0.2rem 0.65rem; font: inherit; font-size: var(--fs-body-sm); color: var(--text-secondary); cursor: pointer; }
  .ex-chip:hover { border-color: var(--accent); color: var(--text-primary); }

  .log { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; max-height: 32rem; overflow-y: auto; }
  .log li { padding: 0.5rem 0; border-bottom: 1px solid var(--line-hair); }
  .log li.blocked { border-left: 3px solid var(--error); padding-left: 0.6rem; }
  .log-hd { display: flex; flex-wrap: wrap; gap: 0.4rem 0.6rem; align-items: center; }
  .t { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-muted); }
  .tag { font-family: var(--font-mono); font-size: var(--fs-label-xs); text-transform: uppercase; letter-spacing: 0.06em; border: 1px solid var(--line-strong); padding: 0 0.35rem; border-radius: 2px; color: var(--text-muted); }
  .tag.ok { border-color: var(--success); color: var(--success); }
  .tag.warn { border-color: var(--warn); color: var(--warn); }
  .tag.bad { border-color: var(--error); color: var(--error); }
  .tag.ink { border-color: var(--accent-ink); color: var(--accent-ink); }
  .content { margin: 0.25rem 0 0; font-size: var(--fs-body-sm); overflow-wrap: anywhere; white-space: pre-wrap; }
  .blocked .content { color: var(--text-secondary); }
  .why { margin: 0.2rem 0 0; font-size: var(--fs-body-sm); color: var(--error); }

  details summary { cursor: pointer; }
  .prompt { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font-family: var(--font-mono); font-size: var(--fs-label-xs); line-height: 1.55; color: var(--text-secondary); border: 1px solid var(--line-hair); padding: 0.6rem 0.7rem; max-height: 28rem; overflow-y: auto; }
  @media (max-width: 640px) {
    .checks li { grid-template-columns: 1.4rem 1fr; }
    .basis { grid-column: 2; }
  }
</style>
