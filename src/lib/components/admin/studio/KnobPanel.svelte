<script lang="ts">
  // One section of the studio's knobs ($lib/design/knobs), drawn from their
  // entries in $lib/design/controls: a heading per group, ready-made settings
  // first, then a slider for a number or a row of buttons for a choice. A new
  // knob needs no code here, only a drawing in `sample` if one helps.
  import type { Snippet } from 'svelte';
  import type { FamilyId } from '$lib/design/score';
  import Follows from './Follows.svelte';
  import OwnNote from './OwnNote.svelte';
  import StudioRange from './StudioRange.svelte';
  import type { PanelProps } from './panel';
  import { useStudio } from './studio.svelte';
  import { KNOB_CONTROLS, KNOB_GROUPS, KNOB_PRESETS, knobNow, setKnobs, type KnobControl, type KnobSection } from '$lib/design/controls';
  import type { KnobValues } from '$lib/design/knobs';

  interface Props extends PanelProps {
    section: KnobSection;
    /** Something of the caller's own under a group's knobs. */
    after?: Snippet<[string]>;
  }
  let { section, layer, inherited, edit, commit, site, after }: Props = $props();

  const studio = useStudio();
  /** Tried on the page in the preview, and nothing there follows it. */
  const idle = (id: string) => !!studio?.moves && !studio.moves.has(id);
  /** The groups Check has a figure for. */
  const FAMILY: Partial<Record<string, FamilyId>> = { Corners: 'corners', Density: 'space' };
  /** Four across is too narrow for their names. */
  const across = (k: KnobControl) => {
    const n = Object.keys(k.names ?? {}).length;
    return n === 4 ? 2 : n;
  };
  const now = (k: KnobControl) => knobNow(k.id, layer.knobs, inherited.knobs);
  const put = (values: KnobValues, record = true) => edit((l) => setKnobs(l, values, inherited.knobs), record);
  const isOn = (values: KnobValues) => Object.entries(values).every(([id, v]) => knobNow(id as KnobControl['id'], layer.knobs, inherited.knobs) === v);
  /** Knobs whose choices are easier to see than to read. */
  const DRAWN = ['cardStyle', 'mainButton', 'otherButtons', 'texture', 'links'];
</script>

{#snippet sample(id: string, option: string)}
  {#if id === 'cardStyle'}<span class="s-ground"><span class="s-card {option}"><i></i><i></i></span></span>
  {:else if id === 'mainButton'}<span class="s-btn {option}">Save</span>
  {:else if id === 'otherButtons'}<span class="s-btn other {option}">Edit</span>
  {:else if id === 'links'}<span class="s-text">See <span class="s-link {option}">the list</span></span>
  {:else}<span class="s-tex {option}"></span>{/if}
{/snippet}

{#each KNOB_GROUPS[section] as group (group)}
  {@const presets = KNOB_PRESETS[group]}
  <section class="group">
    <h3>{group}</h3>
    {#if FAMILY[group]}<Follows family={FAMILY[group]} />{/if}
    {#if presets}
      <div class="presets sr-grid" data-kind="cols" style="--cols: {presets.length}; --cols-phone: {presets.length}" role="group" aria-label="{group}: ready-made">
        {#each presets as p (p.name)}
          <button type="button" class:on={isOn(p.knobs)} aria-pressed={isOn(p.knobs)} onclick={() => put(p.knobs)}>{p.name}</button>
        {/each}
      </div>
    {/if}
    {#each KNOB_CONTROLS.filter((k) => k.group === group) as k (k.id)}
      <div id="ctl-{k.id}" class="knob">
        {#if k.kind === 'number'}
          <StudioRange
            setting={k.id}
            label={k.label}
            help={k.help}
            value={(layer.knobs[k.id] as number | undefined) ?? null}
            fallback={(inherited.knobs[k.id] as number | undefined) ?? k.stock}
            min={k.min}
            max={k.max}
            step={k.step}
            format={k.format ?? String}
            resetLabel={site ? 'Back to the original' : 'Same as the rest of the site'}
            onchange={(v) => (v === null ? edit((l) => delete l.knobs[k.id], false) : put({ [k.id]: v }, false))}
            oncommit={commit}
          />
        {:else}
          <p class="kl" id="kl-{k.id}">{k.label}</p>
          <p class="help">{k.help}</p>
          <div class="choices sr-grid" data-kind="cols" style="--cols: {across(k)}; --cols-phone: {across(k)}" role="group" aria-labelledby="kl-{k.id}">
            {#each Object.entries(k.names ?? {}) as [option, name] (option)}
              <button type="button" class:on={now(k) === option} aria-pressed={now(k) === option} onclick={() => put({ [k.id]: option })}>
                {#if DRAWN.includes(k.id)}<span class="sample" aria-hidden="true">{@render sample(k.id, option)}</span>{/if}
                <span>{name}</span>
              </button>
            {/each}
          </div>
          {#if k.section !== 'finish' && idle(k.id)}<p class="idle">Nothing on this page follows it.</p>{/if}
          <OwnNote ids={[k.id]} />
          {#if layer.knobs[k.id] !== undefined}
            <button type="button" class="link" onclick={() => edit((l) => delete l.knobs[k.id])}>{site ? 'Back to the original' : 'Same as the rest of the site'}</button>
          {/if}
        {/if}
      </div>
    {/each}
    {@render after?.(group)}
  </section>
{/each}

<style>
  .group {
    padding: 16px;
    border-bottom: 1px solid var(--line-hair);
  }
  h3 {
    font-weight: 600;
    margin: 0 0 8px;
    font-size: var(--fs-body);
  }
  .kl {
    margin: 0;
    font-size: var(--fs-label);
    font-weight: 600;
  }
  .help {
    margin: 2px 0 8px;
    font-size: var(--fs-label);
    color: var(--text-muted);
    line-height: 1.45;
  }
  .knob {
    padding: 4px 0;
  }
  .idle {
    margin: 0 0 8px;
    font-size: var(--fs-label);
    font-style: italic;
    color: var(--text-muted);
  }
  .choices,
  .presets {
    gap: 6px;
  }
  .choices {
    padding-bottom: 8px;
  }
  /* Doubled class: admin's global pressed-button styles must not repaint these. */
  .choices.choices button,
  .presets.presets button {
    display: grid;
    gap: 8px;
    align-content: end;
    justify-items: center;
    min-width: 0;
    min-height: 36px;
    padding: 8px 6px;
    font: inherit;
    font-size: var(--fs-label);
    line-height: 1.25;
    text-align: center;
    overflow-wrap: anywhere;
    color: inherit;
    background: transparent;
    border: 1px solid var(--line-strong);
    border-radius: 2px;
    cursor: pointer;
  }
  .choices.choices button:hover,
  .presets.presets button:hover {
    border-color: var(--accent);
  }
  .choices.choices button.on,
  .presets.presets button.on {
    border-color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
    background: var(--accent-tint-08);
  }
  .link {
    padding: 0 0 8px;
    font: inherit;
    font-size: var(--fs-label);
    color: var(--accent-text);
    background: none;
    border: 0;
    cursor: pointer;
    text-decoration: underline;
    text-underline-offset: 3px;
  }

  /* ——— the drawings ——— */
  .sample {
    display: grid;
    justify-items: center;
    width: 100%;
  }
  .s-ground {
    display: grid;
    place-items: center;
    width: 100%;
    padding: 8px 0;
  }
  .s-card {
    display: grid;
    gap: 5px;
    width: 48px;
    padding: 8px;
    border: 1px solid transparent;
  }
  .s-card i {
    height: 3px;
    background: var(--text-ghost);
  }
  .s-card i:last-child {
    width: 60%;
  }
  .s-card.outlined {
    background: var(--surface-card);
    border-color: var(--line-strong);
  }
  .s-card.filled {
    background: var(--card-bg);
  }
  .s-card.raised {
    --card-shadow: 0 3px 10px color-mix(in srgb, var(--fixed-black) 45%, transparent);
    background: var(--surface-card);
    box-shadow: var(--card-shadow);
  }
  .s-btn {
    padding: 5px 10px;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    color: var(--text-primary);
    border: 1px solid var(--text-primary);
  }
  .s-btn.ink {
    color: var(--bg);
    background: var(--text-primary);
  }
  .s-btn.accent {
    color: var(--bg);
    background: var(--accent-text);
    border-color: var(--accent-text);
  }
  .s-btn.other {
    border-color: var(--line-strong);
  }
  .s-btn.quiet {
    border-color: transparent;
    background: var(--card-bg);
  }
  .s-btn.underlined {
    border-color: transparent;
    text-decoration: underline;
    text-underline-offset: 0.3em;
  }
  .s-text {
    font-size: var(--fs-label);
  }
  .s-link {
    color: var(--accent-text);
  }
  .s-link.always {
    text-decoration: underline;
    text-underline-offset: 0.18em;
  }
  .s-tex {
    width: 100%;
    height: 32px;
    border: 1px solid var(--line-hair);
  }
  .s-tex.dots {
    background: radial-gradient(circle, var(--text-ghost) 1px, transparent 1.4px) 0 0 / 9px 9px;
  }
  .s-tex.grid {
    background:
      linear-gradient(var(--line-strong) 1px, transparent 1px) 0 0 / 11px 11px,
      linear-gradient(90deg, var(--line-strong) 1px, transparent 1px) 0 0 / 11px 11px;
  }
  .s-tex.lines {
    background: repeating-linear-gradient(var(--line-strong) 0 1px, transparent 1px 5px);
  }
</style>
