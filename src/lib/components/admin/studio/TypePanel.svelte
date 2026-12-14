<script lang="ts">
  // The design studio's Type tab: font pairings, a face for each role
  // (headlines, text, labels and code), headline weight and spacing, and the
  // size of all text. Faces come from the fixed list in $lib/design/themes;
  // the site loads the ones a page needs from Google Fonts.
  import StudioRange from '$lib/components/admin/studio/StudioRange.svelte';
  import { mergeLayers, type ThemeLayer, type TypeSettings } from '$lib/design/studio';
  import { FONTS, PAIRINGS, STOCK_FONTS, fontById, type FontRole, type Pairing } from '$lib/design/themes';

  interface Props {
    layer: ThemeLayer;
    inherited: ThemeLayer;
    edit: (fn: (l: ThemeLayer) => void, record?: boolean) => void;
    commit: () => void;
    site: boolean;
  }
  let { layer, inherited, edit, commit, site }: Props = $props();

  const eff = $derived(mergeLayers(inherited, layer));
  const faceOf = (role: FontRole) => eff.type[role] ?? STOCK_FONTS[role];
  const stack = (id: string | undefined) => fontById(id)?.stack ?? 'inherit';

  const ROLES: { role: FontRole; label: string; help: string }[] = [
    { role: 'display', label: 'Headlines', help: 'Page titles, section heads and big figures.' },
    { role: 'body', label: 'Text', help: 'Paragraphs, cards and controls.' },
    { role: 'mono', label: 'Labels and code', help: 'Small capital labels, numbers in tables and code.' },
  ];

  function pickPairing(pr: Pairing) {
    edit((l) => {
      const keep: TypeSettings = { tracking: l.type.tracking };
      l.type = site && pr.id === 'original' ? {} : { display: pr.display, body: pr.body, mono: pr.mono, weight: pr.weight };
      if (keep.tracking !== undefined) l.type.tracking = keep.tracking;
    });
  }
  const pairingOn = (pr: Pairing) => faceOf('display') === pr.display && faceOf('body') === pr.body && faceOf('mono') === pr.mono;

  function pickFace(role: FontRole, id: string) {
    edit((l) => {
      if (!id) delete l.type[role];
      else l.type[role] = id;
    });
  }
  function setNum(k: 'weight' | 'tracking', v: number | null) {
    edit((l) => {
      if (v === null) delete l.type[k];
      else l.type[k] = v;
    }, false);
  }
</script>

<p class="intro">The faces the site is set in. Every headline, paragraph and label follows these.</p>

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
    <div class="role">
      <label for="face-{r.role}">{r.label}</label>
      <p class="help">{r.help}</p>
      <select id="face-{r.role}" value={layer.type[r.role] ?? ''} onchange={(e) => pickFace(r.role, e.currentTarget.value)}>
        <option value="">{site ? 'The original' : 'Same as the rest of the site'} ({fontById(inherited.type[r.role] ?? STOCK_FONTS[r.role])?.name})</option>
        {#each FONTS.filter((f) => f.roles.includes(r.role)) as f (f.id)}
          <option value={f.id}>{f.name}: {f.feel}</option>
        {/each}
      </select>
      <p class="sample {r.role}" style="--font-{r.role}: {stack(faceOf(r.role))}; --font-display-weight: {eff.type.weight ?? 800}">
        {r.role === 'mono' ? 'KICKER LABEL · 1,234.56' : r.role === 'display' ? 'A headline' : 'Body text with a few words in it.'}
      </p>
    </div>
  {/each}
</section>

<section class="colour">
  <h3>Weight and spacing</h3>
  <p class="help">How big text and headings are is on the Sizes tab.</p>
  <StudioRange
    label="Headline weight"
    help="How heavy headlines are. Some faces only come in a few weights."
    value={layer.type.weight ?? null}
    fallback={inherited.type.weight ?? 800}
    min={300}
    max={900}
    step={100}
    format={(v) => ({ 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold', 800: 'Extra bold', 900: 'Black' })[v] ?? String(v)}
    onchange={(v) => setNum('weight', v)}
    oncommit={commit}
  />
  <StudioRange
    label="Headline letter spacing"
    help="Tighter for a punchy, poster look; looser for an airy one."
    value={layer.type.tracking === undefined ? null : Math.round(layer.type.tracking * 1000)}
    fallback={Math.round((inherited.type.tracking ?? -0.02) * 1000)}
    min={-60}
    max={120}
    step={5}
    format={(v) => (v === 0 ? 'Normal' : v < 0 ? `Tighter (${v / 10})` : `Looser (+${v / 10})`)}
    onchange={(v) => setNum('tracking', v === null ? null : v / 1000)}
    oncommit={commit}
  />
</section>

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
    color: var(--accent);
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
