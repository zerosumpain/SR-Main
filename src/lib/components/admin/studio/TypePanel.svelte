<script lang="ts">
  // The design studio's Type tab: how ordinary text reads, font pairings, a
  // face for each role (headlines, text, labels and code), headings, labels
  // and links. Faces come from the fixed list in $lib/design/themes; the site
  // loads the ones a page needs from Google Fonts.
  import KnobPanel from '$lib/components/admin/studio/KnobPanel.svelte';
  import OwnNote from '$lib/components/admin/studio/OwnNote.svelte';
  import StudioRange from '$lib/components/admin/studio/StudioRange.svelte';
  import type { PanelProps } from '$lib/components/admin/studio/panel';
  import { READING_CONTROLS, READING_PRESETS, SCALES, putPairing, setScaleOn, type ReadingPreset } from '$lib/design/controls';
  import { saySpacing, sayWeight } from '$lib/design/settings';
  import type { FamilyId } from '$lib/design/score';
  import { mergeLayers, type ScaleId, type TypeSettings } from '$lib/design/model';
  import { FONTS, PAIRINGS, STOCK_FONTS, fontById, type FontRole, type Pairing } from '$lib/design/themes';

  let { layer, inherited, edit, commit, site }: PanelProps = $props();

  const eff = $derived(mergeLayers(inherited, layer));
  const faceOf = (role: FontRole) => eff.type[role] ?? STOCK_FONTS[role];
  const stack = (id: string | undefined) => fontById(id)?.stack ?? 'inherit';
  const reset = $derived(site ? 'Back to the original' : 'Same as the rest of the site');

  const ROLES: { role: FontRole; label: string; help: string }[] = [
    { role: 'display', label: 'Headlines', help: 'Page titles, section heads and big figures.' },
    { role: 'body', label: 'Text', help: 'Paragraphs, cards and controls.' },
    { role: 'mono', label: 'Labels and code', help: 'Small capital labels, numbers in tables and code.' },
  ];

  const pickPairing = (pr: Pairing) => edit((l) => putPairing(l, pr, site));
  const pairingOn = (pr: Pairing) => faceOf('display') === pr.display && faceOf('body') === pr.body && faceOf('mono') === pr.mono;

  function pickFace(role: FontRole, id: string) {
    edit((l) => {
      if (!id) delete l.type[role];
      else l.type[role] = id;
    });
  }
  type NumKey = 'weight' | 'tracking' | (typeof READING_CONTROLS)[number]['id'];
  const STOCK_NUM: Record<NumKey, number> = { weight: 800, tracking: -0.02, leading: 1, bodyWeight: 400, bodyTracking: 0 };
  /** Set a number, or clear it when it is what would show anyway. */
  function putNum(t: TypeSettings, k: NumKey, v: number | null) {
    if (v === null || v === (inherited.type[k] ?? STOCK_NUM[k])) delete t[k];
    else t[k] = v;
  }
  const setNum = (k: NumKey, v: number | null) => edit((l) => putNum(l.type, k, v), false);

  /** What Check measures each size under. */
  const FAMILY: Partial<Record<ScaleId, FamilyId>> = { text: 'text', headings: 'titles', labels: 'labels' };

  // ——— reading ———
  const scaleNow = (id: ScaleId) => eff.scales[id] ?? 1;
  const readingOn = (p: ReadingPreset) => scaleNow('text') === p.text && (eff.type.leading ?? 1) === p.leading;
  const setReading = (p: ReadingPreset) =>
    edit((l) => {
      setScaleOn(l, 'text', p.text, inherited);
      putNum(l.type, 'leading', p.leading);
    });
  /** Only the weights the face in use comes in: past those, the slider would do nothing. */
  const within = (role: FontRole, min: number, max: number) => {
    const [lo, hi] = fontById(faceOf(role))?.weights ?? [min, max];
    return { min: Math.min(Math.max(min, lo), max), max: Math.max(Math.min(max, hi), min) };
  };
  const heavy = $derived(within('display', 300, 900));
</script>

{#snippet scale(id: ScaleId)}
  {@const d = SCALES.find((x) => x.id === id)!}
  <div id="ctl-{id}">
    <StudioRange
      setting={id}
      family={FAMILY[id]}
      label={d.label}
      help={d.help}
      value={layer.scales[id] === undefined ? null : Math.round(layer.scales[id]! * 100)}
      fallback={Math.round((inherited.scales[id] ?? 1) * 100)}
      min={Math.round(d.min * 100)}
      max={Math.round(d.max * 100)}
      step={Math.round(d.step * 100)}
      format={(v) => (v === 100 ? 'As designed' : `${v}%`)}
      resetLabel={reset}
      onchange={(v) => edit((l) => setScaleOn(l, id, v === null ? null : v / 100, inherited), false)}
      oncommit={commit}
    />
  </div>
{/snippet}

<p class="intro">How the site’s words look: how text reads, the faces it is set in, and the style of titles and labels.</p>

<section class="colour" id="ctl-reading">
  <h3>Reading</h3>
  <p class="help">How paragraphs and other ordinary text are set.</p>
  <div class="presets sr-grid" data-kind="cols" style="--cols: 3; --cols-phone: 3" role="group" aria-label="Reading: ready-made">
    {#each READING_PRESETS as p (p.name)}
      <button type="button" class:on={readingOn(p)} aria-pressed={readingOn(p)} onclick={() => setReading(p)}>
        <span class="aa" aria-hidden="true" style="font-size: {17 * p.text}px; line-height: {1.5 * p.leading}">Aa</span>
        {p.name}
      </button>
    {/each}
  </div>
  {@render scale('text')}
  {#each READING_CONTROLS as r (r.id)}
    {@const span = r.id === 'bodyWeight' ? within('body', r.min, r.max) : r}
    {#if span.max > span.min}
      <div id="ctl-{r.id}">
        <StudioRange
          setting={r.id}
          family={r.id === 'leading' ? 'reading' : undefined}
          label={r.label}
          help={r.help}
          value={layer.type[r.id] ?? null}
          fallback={inherited.type[r.id] ?? r.stock}
          min={span.min}
          max={span.max}
          step={r.step}
          format={r.format}
          resetLabel={reset}
          onchange={(v) => setNum(r.id, v)}
          oncommit={commit}
        />
      </div>
    {/if}
  {/each}
</section>

<section class="colour">
  <h3>Pairings</h3>
  <p class="help">Three faces chosen to work together.</p>
  <div class="cards sr-grid" data-kind="cols" style="--cols: 2">
    {#each PAIRINGS as pr (pr.id)}
      <button type="button" class="card" class:on={pairingOn(pr)} aria-pressed={pairingOn(pr)} onclick={() => pickPairing(pr)}>
        <span class="hl" style="--font-display: {stack(pr.display)}; --font-display-weight: {pr.weight}">Headline</span>
        <span class="tx" style="--font-body: {stack(pr.body)}">Body text reads like this.</span>
        <span class="lb" style="--font-mono: {stack(pr.mono)}">LABEL 0123</span>
        <span class="c-name">{pr.name}</span>
      </button>
    {/each}
  </div>
</section>

<section class="colour">
  <h3>One face at a time</h3>
  {#each ROLES as r (r.role)}
    <div class="role" id="ctl-face-{r.role}">
      <label for="face-{r.role}">{r.label}</label>
      <p class="help">{r.help}</p>
      <select id="face-{r.role}" value={layer.type[r.role] ?? ''} onchange={(e) => pickFace(r.role, e.currentTarget.value)}>
        <option value="">{site ? 'The original' : 'Same as the rest of the site'} ({fontById(inherited.type[r.role] ?? STOCK_FONTS[r.role])?.name})</option>
        {#each FONTS.filter((f) => f.roles.includes(r.role)) as f (f.id)}
          <option value={f.id}>{f.name}: {f.feel}</option>
        {/each}
      </select>
      <OwnNote ids={[`face.${r.role}`]} />
      <p class="sample {r.role}" style="--font-{r.role}: {stack(faceOf(r.role))}; --font-display-weight: {eff.type.weight ?? 800}">
        {r.role === 'mono' ? 'KICKER LABEL · 1,234.56' : r.role === 'display' ? 'A headline' : 'Body text with a few words in it.'}
      </p>
    </div>
  {/each}
</section>

<section class="colour">
  <h3>Headings and labels</h3>
  {@render scale('headings')}
  <div id="ctl-weight">
  <StudioRange
    setting="weight"
    label="Headline weight"
    help="How heavy headlines are, in the weights {fontById(faceOf('display'))?.name ?? 'this face'} comes in."
    value={layer.type.weight ?? null}
    fallback={inherited.type.weight ?? 800}
    min={heavy.min}
    max={heavy.max}
    step={100}
    format={sayWeight}
    onchange={(v) => setNum('weight', v)}
    oncommit={commit}
  />
  </div>
  <div id="ctl-tracking">
  <StudioRange
    setting="tracking"
    label="Headline letter spacing"
    help="Tighter for a punchy, poster look; looser for an airy one."
    value={layer.type.tracking === undefined ? null : Math.round(layer.type.tracking * 1000)}
    fallback={Math.round((inherited.type.tracking ?? -0.02) * 1000)}
    min={-60}
    max={120}
    step={5}
    format={saySpacing}
    onchange={(v) => setNum('tracking', v === null ? null : v / 1000)}
    oncommit={commit}
  />
  </div>
  {@render scale('labels')}
</section>

<KnobPanel section="type" {layer} {inherited} {edit} {commit} {site} />

<style>
  .intro {
    margin: 0;
    padding: 14px 16px;
    font-size: var(--fs-label);
    line-height: 1.5;
    color: var(--text-muted);
    border-bottom: 1px solid var(--line-hair);
  }
  .colour {
    padding: 16px;
    border-bottom: 1px solid var(--line-hair);
  }
  h3 {
    font-weight: 600;
    margin: 0 0 4px;
    font-size: var(--fs-body);
  }
  .help {
    margin: 0 0 8px;
    font-size: var(--fs-label);
    color: var(--text-muted);
    line-height: 1.45;
  }
  .cards {
    gap: 10px;
  }
  .presets {
    gap: 6px;
  }
  /* Doubled class: admin's global pressed-button styles must not repaint these. */
  .presets.presets button {
    display: grid;
    align-content: end;
    justify-items: center;
    padding: 6px;
    font: inherit;
    font-size: var(--fs-label);
    line-height: 1.25;
    color: inherit;
    background: transparent;
    border: 1px solid var(--line-strong);
    border-radius: 2px;
    cursor: pointer;
  }
  .presets.presets button:hover {
    border-color: var(--accent);
  }
  .presets.presets button.on {
    border-color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
    background: var(--accent-tint-08);
  }
  .aa {
    font-family: var(--font-body);
  }
  .card.card {
    display: grid;
    gap: 4px;
    justify-items: start;
    padding: 10px;
    border: 2px solid var(--line-hair);
    border-radius: 2px;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
    min-width: 0;
  }
  .card.card:hover {
    border-color: var(--line-strong);
  }
  .card.card.on {
    border-color: var(--accent);
    background: var(--accent-tint-08);
  }
  .hl {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: 22px;
    line-height: 1.05;
  }
  .tx {
    font-family: var(--font-body);
    font-size: var(--fs-label);
    line-height: 1.35;
  }
  .lb {
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.1em;
    color: var(--text-muted);
  }
  .c-name {
    margin-top: 4px;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    text-transform: uppercase;
    letter-spacing: 0.1em;
    color: var(--accent-text);
  }
  .role {
    display: grid;
    padding: 10px 0;
  }
  .role label {
    font-size: var(--fs-label);
    font-weight: 600;
  }
  select {
    font: inherit;
    font-size: var(--fs-label);
    padding: 8px 10px;
    border: 1px solid var(--line-strong);
    border-radius: 2px;
    background: var(--bg);
    color: inherit;
    min-width: 0;
  }
  .sample.display {
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
  }
  .sample.body {
    font-family: var(--font-body);
  }
  .sample.mono {
    font-family: var(--font-mono);
  }
  .sample {
    margin: 8px 0 0;
    font-size: 20px;
    line-height: 1.2;
    overflow-wrap: anywhere;
  }
</style>
