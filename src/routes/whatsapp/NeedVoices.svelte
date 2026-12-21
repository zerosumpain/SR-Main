<script lang="ts">
  // Voice by need: how jkai sounds for what the conversation needs right now.
  // Edits the draft's tuning in place; the editor submits it as one JSON field.
  import { DEFAULT_TUNING, NEEDS, type GroupTuning, type NeedId } from '$lib/integrations/whatsapp/group/tuning';
  import { HUMOUR, NEED_HUMOUR } from '$lib/components/whatsapp-contacts/group-guide';

  let { tuning = $bindable(), groupHumour }: { tuning: GroupTuning; groupHumour: number } = $props();

  const groupHumourLabel = $derived(HUMOUR[Math.max(0, Math.min(3, groupHumour))].label.toLowerCase());
  const onCount = $derived(NEEDS.filter((n) => tuning.needs[n.id].on).length);

  function setHumour(id: NeedId, v: string) {
    tuning.needs[id].humour = v === '' ? null : Number(v);
  }
  function reset(id: NeedId) {
    tuning.needs[id] = { ...DEFAULT_TUNING.needs[id] };
  }
  const changed = (id: NeedId) => {
    const a = tuning.needs[id];
    const b = DEFAULT_TUNING.needs[id];
    return a.note !== b.note || a.humour !== b.humour || a.on !== b.on;
  };
</script>

<section class="block">
  <div class="hd">
    <h3 class="sr-label-tight">Voice by need</h3>
    <span class="meta">{tuning.adaptive ? `${onCount} of ${NEEDS.length} on` : 'off'}</span>
  </div>
  <label class="feat" class:on={tuning.adaptive}>
    <input type="checkbox" bind:checked={tuning.adaptive} />
    <span>
      <strong>Change its voice to fit the moment</strong>
      <span>Before each reply it reads what the chat needs (banter, a plan, an answer, support, settling an argument) and uses the voice you set for that. Otherwise it always sounds the same, at {groupHumourLabel} humour.</span>
    </span>
  </label>

  <div class="needs sr-grid" class:off={!tuning.adaptive} data-kind="tiles" style="--layout-tile-min: 19rem">
    {#each NEEDS as n (n.id)}
      {@const v = tuning.needs[n.id]}
      <div class="need" class:on={v.on && tuning.adaptive}>
        <label class="need-hd">
          <input type="checkbox" bind:checked={tuning.needs[n.id].on} disabled={!tuning.adaptive} />
          <strong>{n.label}</strong>
        </label>
        <p class="when">{n.when}</p>
        <div class="hum" role="group" aria-label="Humour for {n.label}">
          <span class="sr-label-tight">Humour</span>
          <span class="seg">
            {#each NEED_HUMOUR as h (h.value)}
              {@const cur = v.humour === null ? '' : String(v.humour)}
              <button
                type="button"
                class="seg-btn"
                class:on={cur === h.value}
                aria-pressed={cur === h.value}
                disabled={!tuning.adaptive || !v.on}
                title={h.value === '' ? `The group's own setting (${groupHumourLabel})` : undefined}
                onclick={() => setHumour(n.id, h.value)}>{h.label}</button>
            {/each}
          </span>
        </div>
        <label class="field">
          <span class="sr-label-tight">How to sound</span>
          <textarea class="nm-text-input" rows="3" maxlength="400" bind:value={tuning.needs[n.id].note} disabled={!tuning.adaptive || !v.on}></textarea>
        </label>
        {#if changed(n.id)}
          <button type="button" class="row-link reset" onclick={() => reset(n.id)}>Back to the default</button>
        {/if}
      </div>
    {/each}
  </div>
  <p class="help">Someone struggling always wins over a joke, whatever is set here. Each reply records which need it read; see the log on the Advanced tab.</p>
</section>

<style>
  .block { display: flex; flex-direction: column; gap: 0.55rem; padding-bottom: 1.1rem; border-bottom: 1px solid var(--line-hair); }
  .hd { display: flex; justify-content: space-between; align-items: baseline; }
  .hd h3 { margin: 0; }
  .meta { font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.08em; }
  .help { margin: 0; font-size: var(--fs-body-sm); color: var(--text-secondary); }

  .feat { display: flex; gap: 0.6rem; align-items: flex-start; border: 1px solid var(--line-hair); padding: 0.6rem 0.7rem; cursor: pointer; }
  .feat.on { border-color: var(--accent-ink); }
  .feat input { margin-top: 0.2rem; accent-color: var(--accent-ink); }
  .feat > span { display: flex; flex-direction: column; gap: 0.15rem; }
  .feat strong { font-size: var(--fs-body-sm); }
  .feat > span > span { font-size: var(--fs-body-sm); color: var(--text-secondary); }

  .needs { display: grid; gap: 0.6rem; }
  .needs.off { opacity: 0.5; }
  .need { border: 1px solid var(--line-hair); border-left: 3px solid var(--line-strong); padding: 0.65rem 0.75rem; display: flex; flex-direction: column; gap: 0.45rem; min-width: 0; }
  .need.on { border-left-color: var(--accent-ink); }
  .need-hd { display: flex; gap: 0.5rem; align-items: center; cursor: pointer; }
  .need-hd input { accent-color: var(--accent-ink); }
  .need-hd strong { font-size: var(--fs-body-sm); }
  .when { margin: 0; font-size: var(--fs-body-sm); color: var(--text-secondary); }
  .hum { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; }
  .seg { display: inline-flex; flex-wrap: wrap; border: 1px solid var(--line-strong); max-width: 100%; }
  .seg-btn { padding: 4px 9px; background: none; border: 0; font-family: var(--font-mono); font-size: var(--fs-label-xs); letter-spacing: 0.08em; text-transform: uppercase; color: var(--text-muted); cursor: pointer; }
  .seg-btn + .seg-btn { border-left: 1px solid var(--line-strong); }
  .seg-btn.on { background: var(--text-primary); color: var(--bg); }
  .seg-btn:disabled { cursor: default; }
  .seg-btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
  .field { display: flex; flex-direction: column; gap: 0.3rem; min-width: 0; }
  .field textarea { width: 100%; box-sizing: border-box; resize: vertical; }
  .reset { align-self: flex-start; }
</style>
