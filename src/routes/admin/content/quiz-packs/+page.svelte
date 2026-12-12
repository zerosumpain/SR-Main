<script lang="ts">
  import type { PageData } from './$types';
  import PageWrap from '$lib/components/admin/PageWrap.svelte';
  import PageHeader from '$lib/components/admin/PageHeader.svelte';

  let { data }: { data: PageData } = $props();
  const when = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const LABEL = { draft: 'Draft', drafting: 'Writing…', approved: 'On the TV' } as const;
</script>

<svelte:head><title>Kelly's Quiz Night · Content</title></svelte:head>

<PageWrap>
  {#snippet head()}
    <PageHeader
      kicker="Content · Quiz packs"
      title="Kelly's Quiz Night"
      sub="Quiz packs about the family. Give a pack a subject, paste in notes and add old photos with a caption each (who, where, when); jkai drafts questions from them and nothing else. Edit, then approve — an approved pack is on the TV's Quiz Night."
    />
  {/snippet}

  <section class="nm-sec">
    <form method="POST" action="?/create" class="qp-new sr-grid" data-kind="cols">
      <label><span class="field-label">Title</span><input class="text-input" name="title" maxlength="60" required placeholder="Whitby, summer 2015" /></label>
      <label><span class="field-label">Subject</span><input class="text-input" name="subject" maxlength="60" placeholder="Family holidays" /></label>
      <label class="qp-wide"><span class="field-label">Notes</span><textarea class="text-input area" name="notes" rows="5" placeholder="What happened, who was there, the bits everyone remembers…"></textarea></label>
      <button class="cta" type="submit">New pack</button>
    </form>
  </section>

  <h2 class="kicker">Packs</h2>
  {#if data.packs.length === 0}
    <p class="qp-muted">No packs yet.</p>
  {:else}
    <ul class="qp-list">
      {#each data.packs as p (p.id)}
        <li>
          <a class="link" href="/admin/content/quiz-packs/{p.id}">{p.title}</a>
          <span class="qp-muted">{p.subject ? `${p.subject} · ` : ''}{p.questions} questions · {p.photos} photos · {when(p.updatedAt)}</span>
          <span class="pill qp-status" class:t-good={p.status === 'approved'}>{LABEL[p.status]}</span>
        </li>
      {/each}
    </ul>
  {/if}
</PageWrap>

<style>
  .kicker { margin-top: 1.5rem; }
  .qp-new { display: grid; --cols: 2; gap: 0.75rem; align-items: end; }
  .qp-wide { grid-column: 1 / -1; }
  .qp-new .cta { justify-self: start; }
  label { display: flex; flex-direction: column; }
  label .field-label { margin-bottom: 6px; }
  label .text-input { flex: none; }
  .qp-list { list-style: none; padding: 0; margin: 0; display: grid; gap: 0.6rem; }
  .qp-list li { display: flex; flex-wrap: wrap; gap: 0.4rem 1rem; align-items: baseline; border-top: 1px solid var(--line-hair); padding-top: 0.6rem; }
  .qp-list a { font-weight: 600; }
  .qp-muted { color: var(--text-muted); font-size: var(--fs-nav); }
  .qp-status { margin-left: auto; }
  @media (max-width: 640px) {
    .qp-new { grid-template-columns: 1fr; --cols: 1; }
  }
</style>
