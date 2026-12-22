<script lang="ts">
  // Along the bottom of every page while the owner tries a saved design on the
  // real site: what it is, that nobody else sees it, and the way out or in.
  // The studio's own preview hides it (StudioFrame). It is drawn in colours and
  // a face of its own: the design being tried may be one nobody can read, and
  // this is the way out of it.
  import { invalidateAll } from '$app/navigation';
  import { STUDIO_ROUTE } from '$lib/design/model';
  import { act } from './actions';

  let { trial }: { trial: { id: string; name: string } } = $props();
  const FIXED = '--tb-ground: #14100c; --tb-ink: #ffffff; --tb-line: #8f8478; --tb-mark: #ff9f4a; font-family: system-ui, sans-serif';
  /** What publishing it would do, asked of the server at the press. */
  interface Weighed extends Record<string, unknown> {
    base: string;
    changes: number;
    faint: string[];
    gone: boolean;
  }
  let weighed = $state.raw<Weighed | null>(null);
  let busy = $state(false);
  let error = $state('');

  async function weigh() {
    busy = true;
    error = '';
    const r = await act<Weighed>('weigh', { id: trial.id });
    busy = false;
    if (r.ok) weighed = r.data;
    else error = r.error;
  }
  async function go(action: 'stopTrying' | 'publishVersion') {
    busy = true;
    error = '';
    const r = await act(action, { id: trial.id, base: weighed?.base ?? '' });
    busy = false;
    weighed = null;
    if (r.ok) await invalidateAll();
    else error = r.data?.onSite ? 'Another tab or device published just now, so this was not. Press Publish to see what it would change.' : r.error;
  }
</script>

<div class="sr-studio-trial" role="status" style={FIXED}>
  <p>
    {#if error}{error}
    {:else if weighed}
      {#if weighed.gone}<strong>{trial.name}</strong> cannot be published: nobody could read it.
      {:else}Put <strong>{trial.name}</strong> on the site for everyone? It changes {weighed.changes} thing{weighed.changes === 1 ? '' : 's'} from what is there now.{/if}
      {#if weighed.faint.length}<span class="faint">Hard to read: {weighed.faint.slice(0, 3).join('; ')}{weighed.faint.length > 3 ? `; and ${weighed.faint.length - 3} more` : ''}.</span>{/if}
    {:else}Trying <strong>{trial.name}</strong>. Only you can see this.{/if}
  </p>
  <div class="do">
    {#if weighed && !weighed.gone}
      <button type="button" disabled={busy} onclick={() => go('publishVersion')}>{busy ? 'Publishing…' : weighed.faint.length ? 'Publish it anyway' : 'Yes, publish it'}</button>
      <button type="button" disabled={busy} onclick={() => (weighed = null)}>No</button>
    {:else}
      {#if !weighed}<button type="button" disabled={busy} onclick={weigh}>Publish</button>{/if}
      <a href="{STUDIO_ROUTE}?version={trial.id}">Change it</a>
      <button type="button" disabled={busy} onclick={() => go('stopTrying')}>Stop trying</button>
    {/if}
  </div>
</div>

<style>
  .sr-studio-trial {
    position: fixed;
    inset: auto 0 0 0;
    z-index: 990;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px 20px;
    padding: 8px 16px calc(8px + env(safe-area-inset-bottom));
    background: var(--tb-ground);
    color: var(--tb-ink);
    border-top: 3px solid var(--tb-mark);
    font-size: 16px;
    font-weight: 400;
    line-height: 1.4;
    letter-spacing: 0;
  }
  p {
    flex: 1 1 260px;
    margin: 0;
    color: inherit;
    font: inherit;
    overflow-wrap: anywhere;
  }
  .faint {
    display: block;
    color: var(--tb-mark);
  }
  .do {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  /* The doubled class is above any rule a design brings for buttons and links. */
  .do.do :is(button, a) {
    padding: 6px 12px;
    border: 1px solid var(--tb-line);
    border-radius: 0;
    background: var(--tb-ground);
    color: var(--tb-ink);
    font: inherit;
    font-size: 14px;
    letter-spacing: 0;
    text-transform: none;
    text-decoration: none;
    cursor: pointer;
  }
  .do.do :is(button, a):hover {
    border-color: var(--tb-mark);
    color: var(--tb-mark);
  }
  .do.do :is(button, a):focus-visible {
    outline: 2px solid var(--tb-mark);
    outline-offset: 2px;
  }
  @media (pointer: coarse) {
    .do.do :is(button, a) {
      min-height: 44px;
      box-sizing: border-box;
      display: inline-flex;
      align-items: center;
    }
  }
</style>
