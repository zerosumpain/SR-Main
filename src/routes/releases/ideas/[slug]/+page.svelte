<script lang="ts">
  // ONE IDEA, for as long as it lasts: who suggested it, where it has got to and
  // the one thing to do next, what was asked for, and in the end whether it worked.
  import CoverBand from '$lib/components/sr/CoverBand.svelte';
  import PageFrame from '$lib/components/sr/PageFrame.svelte';
  import Outcome from '$lib/components/releases/hub/Outcome.svelte';
  import Rooms from '$lib/components/releases/hub/Rooms.svelte';
  import WorkRow from '$lib/components/releases/hub/WorkRow.svelte';
  import { useAct } from '$lib/components/releases/hub/use-act.svelte';
  import Track from '../Track.svelte';

  let { data } = $props();
  const doing = useAct();
  let text = $state('');

  async function say(e: SubmitEvent) {
    e.preventDefault();
    if (text.trim() && !doing.busy && (await doing.act({ action: 'note', slug: data.slug, text }))) text = '';
  }
</script>

<svelte:head>
  <title>{data.title} · Ideas</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<PageFrame type="report" path="/releases/ideas" footer={[`strangeramblings.com/releases/ideas/${data.slug}`, 'Owner only']}>
  {#snippet head()}<CoverBand kicker="Shipped, one idea" title={[data.title]} long strap={data.where} />{/snippet}
  {#snippet nav()}<Rooms here="ideas" />{/snippet}

  <section class="band">
    <div class="inner page">
      {#each data.missing as m (m.what)}<p class="bad" role="alert"><b>{m.what} could not be read.</b> {m.error}</p>{/each}
      <Outcome outcome={doing.outcome} />
      {#if data.line}<Track item={data.line} />{/if}
      {#if data.work}<ul class="row"><WorkRow work={data.work} now={data.now} busy={doing.busy} act={doing.act} /></ul>{/if}

      <div class="two sr-grid" data-kind="split">
        <div>
          <h2>What was asked for</h2>
          <p class="asked">{data.detail || data.title}</p>
          {#if data.mustHave.length}<h3>It must</h3><ul>{#each data.mustHave as m, i (i)}<li>{m}</li>{/each}</ul>{/if}
          {#if data.line?.promise}<h3>It is meant to change</h3><p>{data.line.promise}</p>{/if}
          <p class="soft">{data.from}{#if data.note}{' '}<a class="link" href={data.note}>The note it came from</a>{/if}{#if data.pr}{' '}<a class="link" href={data.pr} target="_blank" rel="noopener">Its pull request</a>{/if}</p>
        </div>
        {#if data.open || data.notes.length}
          <div>
            <h2>Notes</h2>
            {#if data.notes.length}<ul class="notes">{#each data.notes as n (n.id)}<li><p>{n.text}</p><span class="soft">{n.mine ? 'You' : 'jkai'}, {n.when}</span></li>{/each}</ul>{/if}
            {#if data.open}
              <form onsubmit={say}>
                <label for="note">Something whoever builds it should know</label>
                <textarea id="note" class="text-input" rows="3" maxlength="2000" bind:value={text}></textarea>
                <button type="submit" class="btn" disabled={doing.busy || !text.trim()}>Add the note</button>
              </form>
            {/if}
          </div>
        {/if}
      </div>
    </div>
  </section>
</PageFrame>

<style>
  .page { display: grid; grid-template-columns: minmax(0, 1fr); gap: clamp(28px, 3.4vw, 48px); }
  .page > :global(div:empty) { display: none; }
  .row { margin: 0; padding: 0; list-style: none; border-top: 4px solid var(--text-primary); }
  .two { gap: clamp(28px, 4vw, 64px); }
  h2 { margin: 0 0 14px; padding-bottom: 10px; border-bottom: 4px solid var(--text-primary); font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-num-md); line-height: 1.08; letter-spacing: var(--tracking-heading); text-transform: none; }
  h3 { margin: 22px 0 6px; font-family: var(--font-body); font-size: var(--fs-body); font-weight: 700; letter-spacing: 0; text-transform: none; }
  p { margin: 0; line-height: 1.5; overflow-wrap: anywhere; }
  .asked { white-space: pre-line; }
  .two ul { margin: 0; padding-left: 1.2em; line-height: 1.5; }
  .soft { margin-top: 18px; font-size: var(--fs-body-sm); color: var(--text-secondary); }
  .two .notes { padding: 0; list-style: none; }
  .notes li { padding: 0 0 14px; margin-bottom: 14px; border-bottom: 1px solid var(--line-strong); }
  form { display: grid; justify-items: start; gap: 10px; }
  label { font-weight: 700; }
  textarea { width: 100%; font-family: var(--font-body); font-size: var(--fs-body); resize: vertical; }
  .bad { padding: 12px 16px; background: var(--surface-sunken); border-left: 6px solid var(--error); font-size: var(--fs-body-sm); }
</style>
