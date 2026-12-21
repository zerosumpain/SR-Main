<script lang="ts">
  // Every word the group engine is told in this group, editable. The base
  // prompt is a form field of its own; every other template is an override in
  // the draft's tuning (empty or unchanged = the default). The JSON formats the
  // engine parses are shown but fixed.
  import type { GroupTuning } from '$lib/integrations/whatsapp/group/tuning';
  import {
    FIXED_TEXTS,
    PROMPT_TEMPLATES,
    TEMPLATE_SECTIONS,
    type PromptTemplate,
    type TemplateSection,
  } from '$lib/integrations/whatsapp/group/templates';

  let {
    tuning = $bindable(),
    basePrompt = $bindable(),
    defaultPrompt,
    preview,
  }: {
    tuning: GroupTuning;
    basePrompt: string;
    defaultPrompt: string;
    preview: { system: string; user: string };
  } = $props();

  const sections = (Object.keys(TEMPLATE_SECTIONS) as TemplateSection[]).map((id) => ({
    id,
    ...TEMPLATE_SECTIONS[id],
    items: PROMPT_TEMPLATES.filter((t) => t.section === id),
  }));
  const edited = $derived(Object.keys(tuning.prompts).length + (basePrompt.trim() ? 1 : 0));
  const editedIn = (items: readonly PromptTemplate[]) => items.filter((t) => t.id in tuning.prompts).length;

  function setPrompt(t: PromptTemplate, v: string) {
    if (!v.trim() || v.trim() === t.default) delete tuning.prompts[t.id];
    else tuning.prompts[t.id] = v;
  }
  function resetAll() {
    if (!confirm('Put every prompt for this group back to the default? (Save to keep it.)')) return;
    tuning.prompts = {};
    basePrompt = '';
  }
</script>

<div class="prompts">
  <section class="block">
    <div class="hd">
      <h3 class="sr-label-tight">Everything it is told</h3>
      <span class="meta">{edited ? `${edited} rewritten` : 'all defaults'}</span>
    </div>
    <p class="help">
      Every piece of text jkai is given in this group, in the order it is used. Rewrite any of it for this group only; empty or unchanged means the
      default. Wording changes how it talks, never what it can reach: that is fixed in code and checked on the Safety tab.
    </p>
    {#if edited}<button type="button" class="row-link danger" onclick={resetAll}>Put everything back to the defaults</button>{/if}
  </section>

  <details class="block">
    <summary class="sr-label-tight">The next reply, in full ({Math.round((preview.system.length + preview.user.length) / 100) / 10}k characters)</summary>
    <p class="help">Assembled from everything below with your unsaved changes, exactly as the model would receive it.</p>
    <pre class="full">{preview.system}</pre>
    <pre class="full">{preview.user}</pre>
  </details>

  <section class="block">
    <div class="hd">
      <span class="sr-label-tight">Base prompt: who jkai is here</span>
      {#if basePrompt.trim()}<span class="tag">Rewritten</span>{/if}
    </div>
    <p class="help">Said first. The personality, instructions and tone settings follow it.</p>
    <textarea class="nm-text-input mono" name="basePrompt" rows="6" maxlength="8000" bind:value={basePrompt} placeholder={defaultPrompt}></textarea>
    {#if basePrompt.trim()}<button type="button" class="row-link reset" onclick={() => (basePrompt = '')}>Use the default</button>{/if}
  </section>

  {#each sections as sec (sec.id)}
    {@const n = editedIn(sec.items)}
    <details class="block sec" open={n > 0}>
      <summary>
        <span class="sr-label-tight">{sec.label}</span>
        <span class="meta">{sec.items.length} text{sec.items.length === 1 ? '' : 's'}{n ? ` · ${n} rewritten` : ''}</span>
      </summary>
      <p class="help">{sec.help}</p>
      {#each sec.items as t (t.id)}
        {@const changed = t.id in tuning.prompts}
        <div class="tpl" class:changed>
          <div class="tpl-hd">
            <span class="tpl-label">{t.label}</span>
            {#if changed}<span class="tag">Rewritten</span>{/if}
            {#if t.vars?.length}<span class="vars">fills in {t.vars.map((v) => `{${v}}`).join(' ')}</span>{/if}
            {#if changed}<button type="button" class="row-link reset" onclick={() => delete tuning.prompts[t.id]}>Default</button>{/if}
          </div>
          {#if t.help}<p class="help">{t.help}</p>{/if}
          <textarea
            class="nm-text-input mono"
            rows={t.rows ?? 2}
            maxlength="6000"
            aria-label={t.label}
            bind:value={() => tuning.prompts[t.id] ?? t.default, (v) => setPrompt(t, v)}
          ></textarea>
        </div>
      {/each}
    </details>
  {/each}

  <details class="block sec">
    <summary>
      <span class="sr-label-tight">Fixed formats</span>
      <span class="meta">not editable</span>
    </summary>
    <p class="help">The shapes the engine reads answers in. Changing these would break replies rather than change them, so they are shown but fixed.</p>
    <span class="tpl-label">Reply format</span>
    <pre class="full">{FIXED_TEXTS.reply}</pre>
    <span class="tpl-label">Memory upkeep format</span>
    <pre class="full">{FIXED_TEXTS.upkeep}</pre>
    <span class="tpl-label">Diary entry format</span>
    <pre class="full">{FIXED_TEXTS.episode}</pre>
  </details>
</div>

<style>
  .prompts { display: flex; flex-direction: column; gap: 1.1rem; }
  .block { display: flex; flex-direction: column; gap: 0.55rem; padding-bottom: 1.1rem; border-bottom: 1px solid var(--line-hair); min-width: 0; }
  .block h3 { margin: 0; }
  .hd { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: baseline; gap: 0.5rem; }
  .help { margin: 0; font-size: var(--fs-body-sm); color: var(--text-secondary); }
  .meta { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.08em; }
  .tag { font-family: var(--font-mono); font-size: var(--fs-label-xs); text-transform: uppercase; letter-spacing: 0.06em; border: 1px solid var(--accent); color: var(--accent); padding: 0 0.35rem; border-radius: 2px; }
  .row-link { align-self: flex-start; }
  details summary { cursor: pointer; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0.5rem; align-items: baseline; }
  .sec[open] { gap: 0.8rem; }
  .tpl { display: flex; flex-direction: column; gap: 0.3rem; border-left: 2px solid var(--line-hair); padding-left: 0.7rem; min-width: 0; }
  .tpl.changed { border-left-color: var(--accent); }
  .tpl-hd { display: flex; flex-wrap: wrap; gap: 0.4rem 0.7rem; align-items: center; }
  .tpl-label { font-weight: 600; font-size: var(--fs-body-sm); }
  .vars { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--accent-ink); }
  .reset { margin-left: auto; }
  textarea { width: 100%; box-sizing: border-box; resize: vertical; }
  .mono { font-family: var(--font-mono); font-size: var(--fs-label); line-height: 1.5; }
  .full { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font-family: var(--font-mono); font-size: var(--fs-label-xs); line-height: 1.55; color: var(--text-secondary); border: 1px solid var(--line-hair); padding: 0.6rem 0.7rem; max-height: 28rem; overflow-y: auto; }
</style>
