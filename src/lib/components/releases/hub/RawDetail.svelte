<script lang="ts">
  // Every commit and file of one release, over the page.
  import { full, plural } from '$lib/now/maths';
  import type { ConsoleRelease } from '$lib/releases/console';

  let { release, onclose }: { release: ConsoleRelease; onclose: () => void } = $props();

  /** Portal to <body> so the overlay escapes the page's stacking context.
   *  Local, not a shared action — the old one re-appended the node on destroy
   *  and resurrects the overlay, leaving a stuck-open modal with a dead close
   *  button. Focus comes in with it and goes back where it was. */
  function portal(node: HTMLElement) {
    const before = document.activeElement;
    document.body.appendChild(node);
    node.querySelector<HTMLElement>('.close')?.focus();
    return {
      destroy: () => {
        node.remove();
        if (before instanceof HTMLElement) before.focus();
      },
    };
  }
</script>

<svelte:window onkeydown={(e) => { if (e.key === 'Escape') onclose(); }} />

<!-- The house overlay shape (see OpenRouterModelPicker): a backdrop that closes
     on click, Escape on the window, and the two ignores that come with a
     backdrop being a backdrop rather than a control. -->
<!-- svelte-ignore a11y_click_events_have_key_events -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="over sr-portal" use:portal onclick={onclose}>
  <div class="sheet" role="dialog" aria-modal="true" aria-label="Release {release.version}" tabindex="-1" onclick={(e) => e.stopPropagation()}>
    <header>
      <div>
        <h2>{release.title ?? release.version}</h2>
        <p>{release.version}, {full(release.commits.length)} {plural(release.commits.length, 'commit')}, {full(release.files.length)} {plural(release.files.length, 'file')}</p>
      </div>
      <button type="button" class="btn close" onclick={onclose}>Close</button>
    </header>
    <div class="body">
      <h3>Commits</h3>
      <ul>
        {#each release.commits as c (c.sha)}
          <li><code>{c.short}</code> {c.subject}{#if c.body}<pre>{c.body}</pre>{/if}</li>
        {/each}
      </ul>
      <h3>Files</h3>
      <table>
        <tbody>
          {#each release.files as f (f.path)}
            <tr><th scope="row">{f.path}</th><td class="add">+{full(f.insertions)}</td><td class="del">−{full(f.deletions)}</td><td>{f.status}</td></tr>
          {/each}
        </tbody>
      </table>
    </div>
  </div>
</div>

<style>
  .over { position: fixed; inset: 0; z-index: 200; display: flex; align-items: center; justify-content: center; padding: clamp(10px, 3vw, 32px); background: color-mix(in srgb, var(--chrome-bg) 70%, transparent); }
  /* OPAQUE, not --card-bg: that token is a tint, and a panel made of it shows the page through. */
  .sheet { display: flex; flex-direction: column; width: min(1040px, 100%); max-height: 88dvh; background: var(--surface-elevated); color: var(--text-primary); border: 1px solid var(--line-strong); }
  header { display: flex; align-items: flex-start; justify-content: space-between; gap: 20px; padding: 20px 24px; border-bottom: 4px solid var(--text-primary); }
  h2 { margin: 0; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-num-md); line-height: 1.05; letter-spacing: var(--tracking-heading); overflow-wrap: anywhere; }
  header p { margin: 8px 0 0; font-size: var(--fs-label); color: var(--text-secondary); }
  .body { overflow: auto; padding: 20px 24px 28px; font-size: var(--fs-label); line-height: 1.5; }
  h3 { margin: 0 0 8px; font-size: var(--fs-body); }
  ul { margin: 0 0 26px; padding: 0; list-style: none; }
  li { padding: 8px 0; border-top: 1px solid var(--line-hair); overflow-wrap: anywhere; }
  code, table, pre { font-family: var(--font-code); font-size: var(--fs-label-xs); }
  code { margin-right: 8px; color: var(--accent-ink); }
  pre { margin: 8px 0 0; padding: 10px 12px; background: var(--surface-sunken); color: var(--text-secondary); white-space: pre-wrap; overflow-wrap: anywhere; }
  table { width: 100%; border-collapse: collapse; }
  th { font-weight: 400; text-align: left; overflow-wrap: anywhere; }
  th, td { padding: 6px 10px 6px 0; border-top: 1px solid var(--line-hair); }
  td { text-align: right; white-space: nowrap; }
  .add { color: var(--success); }
  .del { color: var(--error); }
</style>
