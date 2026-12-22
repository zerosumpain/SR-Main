<script lang="ts">
  // "Changes go to": every page, a part of the site, or this page. Below it,
  // the parts that already have a design of their own.
  import { describeLayer } from '$lib/design/controls';
  import Icon from './Icon.svelte';
  import Pop from './Pop.svelte';
  import { sameTarget, useStudio } from './studio.svelte';

  const studio = useStudio();
  const isOn = (t: (typeof studio.options)[number]['target']) => (t === null ? studio.site : !!studio.target && sameTarget(studio.target, t));
</script>

{#snippet button()}<span class="lead">Changes go to</span><span class="to">{studio.targetName}</span><Icon name="down" size={12} />{/snippet}

<Pop {button} label="Changes go to: {studio.targetName}" width={320}>
  {#snippet children(close)}
    <div class="menu">
      {#each studio.options as o (o.kind)}
        <button type="button" class="opt" aria-pressed={isOn(o.target)} onclick={() => { studio.aim(o.kind); close(); }}>
          <strong>{o.label}</strong><span>{o.sub}</span>
        </button>
      {/each}
      {#if studio.draft.now.scopes.length}
        <h3>Parts with their own design</h3>
        <ul>
          {#each studio.draft.now.scopes as sc (sc.route + sc.exact)}
            <li>
              <span><strong>{studio.scopeName(sc)}</strong><span class="m">{describeLayer(sc).join(', ') || 'nothing yet'}</span></span>
              <button type="button" class="link" onclick={() => { studio.editScope(sc); close(); }}>Change</button>
              <button type="button" class="link" onclick={() => studio.removeScope(sc)}>Remove</button>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  {/snippet}
</Pop>

<style>
  .lead {
    color: var(--text-muted);
  }
  .to {
    max-width: 150px;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  @media (max-width: 1500px) {
    .lead {
      display: none;
    }
  }
  .menu {
    display: grid;
    padding: 6px;
  }
  .opt {
    display: grid;
    gap: 1px;
    padding: 8px 10px;
    font: inherit;
    font-size: var(--fs-body-sm);
    text-align: left;
    color: inherit;
    background: none;
    border: 0;
    cursor: pointer;
  }
  .opt span,
  .m {
    font-size: var(--fs-label);
    color: var(--text-muted);
  }
  .opt:hover {
    background: var(--accent-tint-08);
  }
  .opt[aria-pressed='true'] {
    color: var(--bg);
    background: var(--text-primary);
  }
  .opt[aria-pressed='true'] span {
    color: inherit;
  }
  h3 {
    margin: 10px 10px 2px;
    font-family: var(--font-body);
    font-size: var(--fs-label);
    font-weight: 600;
    color: var(--text-muted);
  }
  ul {
    margin: 0;
    padding: 0 10px;
    list-style: none;
  }
  li {
    display: flex;
    align-items: baseline;
    gap: 12px;
    padding: 7px 0;
    font-size: var(--fs-body-sm);
    border-top: 1px solid var(--line-hair);
  }
  li > span {
    flex: 1 1 0;
    min-width: 0;
  }
  .m {
    display: block;
  }
  .link {
    padding: 0;
    font: inherit;
    font-size: var(--fs-label);
    color: var(--accent-text);
    background: none;
    border: 0;
    text-decoration: underline;
    text-underline-offset: 3px;
    cursor: pointer;
  }
</style>
