<script lang="ts">
  // A proposal in full: what to do, the steps, what has been got ready, then the
  // case for it, what else was weighed, the case against, and what is not known.
  import { threadHref, type Thinking } from '$lib/daydream/proposals/proposal';
  import { dayWords } from '$lib/daydream/board';
  import { stamp } from '$lib/daydream/format';

  interface Props {
    title: string;
    t: Thinking;
    busy?: boolean;
    onstep: (index: number) => void;
  }
  let { title, t, busy = false, onstep }: Props = $props();
  const p = $derived(t.proposal!);
  const facts = $derived([{ k: 'Worth', v: p.gain }, { k: 'Asks of you', v: p.effort }, { k: 'By', v: p.by ? dayWords(p.by) : '' }].filter((f) => f.v));

  let copied = $state(false);
  async function copy() {
    copied = await navigator.clipboard.writeText(p.prepared!.text).then(() => true, () => false);
  }
</script>

<article class="prop">
  <h2>{title}</h2>
  <p class="rec">{p.recommendation}</p>
  {#if facts.length}<dl class="facts">{#each facts as f (f.k)}<div><dt>{f.k}</dt><dd>{f.v}</dd></div>{/each}</dl>{/if}

  <section>
    <h3>What to do</h3>
    <ol class="steps">
      {#each p.steps as s, i (i)}
        <li>
          <p>{s.text}</p>
          {#if s.who === 'you'}<span class="who">Yours to do</span>
          {:else if s.takenAt}<a class="who" href={threadHref(t.threadId!)} title={stamp(s.takenAt)}>With jkai. See how it went</a>
          {:else if t.threadId}<button type="button" class={p.steps.findIndex((x) => x.who === 'jkai' && !x.takenAt) === i ? 'cta' : 'btn'} disabled={busy} onclick={() => onstep(i)}>Have jkai do it</button>{/if}
        </li>
      {/each}
    </ol>
    {#if p.steps.some((s) => s.who === 'jkai')}<p class="soft">jkai starts at once. It asks you before it sends an email, changes your calendar or deletes anything.</p>{/if}
  </section>

  {#if p.prepared}
    <section>
      <div class="hd"><h3>{p.prepared.title || 'Ready for you'}</h3><button type="button" class="btn sm" onclick={copy}>{copied ? 'Copied' : 'Copy'}</button></div>
      <p class="ready">{p.prepared.text}</p>
    </section>
  {/if}

  <section>
    <h3>Why</h3>
    <ul class="why">
      {#each p.reasons as r, i (i)}
        <li><p>{r.point}</p>{#if r.from}<p class="soft">{#if r.url}<a href={r.url} target="_blank" rel="noopener noreferrer">{r.from}</a>{:else}{r.from}{/if}</p>{/if}</li>
      {/each}
    </ul>
  </section>

  {#if p.options.length > 1}
    <section>
      <h3>What it weighed</h3>
      <ul class="options sr-grid" data-kind="tiles" data-fit>
        {#each p.options as o, i (i)}<li class:picked={o.picked}><p class="name">{o.name}{#if o.picked}<span>Its pick</span>{/if}</p><p>{o.gist}</p></li>{/each}
      </ul>
    </section>
  {/if}

  {#if p.against || p.unsure}
    <div class="two sr-grid" data-kind="tiles" data-fit>
      {#if p.against}<section><h3>The case against</h3><p>{p.against}</p></section>{/if}
      {#if p.unsure}<section><h3>What it is not sure of</h3><p>{p.unsure}</p></section>{/if}
    </div>
  {/if}

  <section class="from">
    <h3>Where it started</h3>
    {#if t.lead}<p><strong>{t.lead.title}</strong></p>{#each t.lead.body.split(/\n{2,}/) as para, i (i)}<p>{para}</p>{/each}{/if}
    {#if t.question}<p class="soft">The question it settled on: {t.question}</p>{/if}
    {#if t.threadId}<p><a href={threadHref(t.threadId)}>Talk it over with jkai</a></p>{/if}
  </section>
</article>

<style>
  h2 {
    margin: 0 0 14px;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: clamp(1.8rem, 4vw, 3rem);
    line-height: 1.04;
    letter-spacing: var(--tracking-title);
    overflow-wrap: anywhere;
    text-wrap: pretty;
  }
  h3 {
    margin: 0 0 10px;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-xs);
    line-height: 1.2;
    letter-spacing: var(--tracking-display);
    text-transform: none;
  }
  p {
    margin: 0;
    line-height: 1.55;
    overflow-wrap: anywhere;
  }
  a {
    color: inherit;
    text-decoration: underline;
    text-underline-offset: 0.2em;
  }
  .rec {
    font-size: var(--fs-body-lg);
  }
  section {
    margin-top: 26px;
    padding-top: 16px;
    border-top: 1px solid var(--line-strong);
  }
  .facts {
    display: flex;
    flex-wrap: wrap;
    gap: 10px 36px;
    margin: 18px 0 0;
  }
  dt,
  .soft,
  .who {
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
  }
  dd {
    margin: 0;
    font-size: var(--fs-num-md);
    font-weight: 700;
    line-height: 1.2;
  }
  ol,
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .steps li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 20px;
    padding: 10px 0;
  }
  .steps li + li {
    border-top: 1px solid var(--line);
  }
  .steps p {
    flex: 1 1 260px;
    font-weight: 600;
  }
  .hd {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 12px;
  }
  .ready {
    padding: 14px 16px;
    background: var(--surface-sunken);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .why {
    display: grid;
    gap: 12px;
  }
  .options {
    --layout-tile-min: 200px;
  }
  .options li {
    padding: 12px 14px;
    border: 1px solid var(--line-strong);
  }
  .options .picked {
    border-width: 3px;
    border-color: var(--text-primary);
  }
  .name {
    display: flex;
    justify-content: space-between;
    gap: 10px;
    margin-bottom: 4px;
    font-weight: 700;
  }
  .name span {
    flex: none;
    font-size: var(--fs-label);
    color: var(--accent-text);
  }
  .two {
    gap: 0 32px;
  }
  .from p + p {
    margin-top: 8px;
  }
  @media (max-width: 640px) {
    .steps :is(.cta, .btn) {
      width: 100%;
      justify-content: center;
      min-height: 44px;
    }
  }
</style>
