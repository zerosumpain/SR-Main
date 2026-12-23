<script lang="ts">
  // One project: a small poster on its own ground, with its drawing, its name
  // and what it is. The whole of it is the link; the owner's controls stand over that.
  import type { Snippet } from 'svelte';
  import { useStage } from '$lib/now/stage.svelte';
  import type { ProjectEntry } from '$lib/projects/views';
  import Art from './Art.svelte';
  import { groundOf, nameOf } from './posters';

  let { e, i, few, owner, controls }: { e: ProjectEntry; i: number; /** There are only one or two of them. */ few: boolean; owner: boolean; controls: Snippet<[ProjectEntry]> } = $props();
  const arrive = useStage()?.arrive;
  const said = $derived(nameOf(e.title));
</script>

<article class="pt" class:few role="listitem" data-ground={groundOf(e)} style="--i: {i}" id="p-{e.key}" {@attach arrive}>
  <div class="pt-art"><Art of={e.key} family={e.family} /></div>
  <div class="pt-in">
    <p class="label pt-kind">{e.kind}<span>{e.section === 'agent' ? e.chips : e.tag}</span></p>
    <h3><a href={e.href} aria-label={e.label} data-sveltekit-reload={e.separateApp ? '' : undefined} target={e.external ? '_blank' : undefined} rel={e.external ? 'noopener' : undefined}>{said.name}</a></h3>
    {#if said.rest}<p class="pt-rest">{said.rest}</p>{/if}
    <p class="pt-blurb">{e.blurb}</p>
    {#if owner}<div class="pt-ctl">{@render controls(e)}</div>{/if}
  </div>
</article>

<style>
  .pt { --pc-ctl-ink: var(--p-text); --pc-ctl-line: var(--p-line); --pc-ctl-hot: var(--p-text); position: relative; flex: 1 1 calc(100% / var(--across) - var(--tiles)); min-width: 0; display: flex; flex-direction: column; container-type: inline-size;
    transition: transform 0.55s cubic-bezier(0.2, 0.9, 0.3, 1) calc(var(--i) * 45ms), opacity 0.2s linear calc(var(--i) * 45ms); }
  .pt[data-wait] { transform: translateY(46px); opacity: 0; }
  .pt-art { flex: none; aspect-ratio: 12 / 7; overflow: hidden; }
  .pt-art :global(svg) { transition: transform 0.5s cubic-bezier(0.2, 0.9, 0.3, 1); }
  .pt-in { flex: 1; display: flex; flex-direction: column; padding: 16px 18px 18px; border-top: 4px solid var(--p-text); }
  .pt-kind.pt-kind { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 14px; margin: 0 0 12px; font-size: var(--fs-label-xs); }
  .pt-kind span { color: var(--p-soft); letter-spacing: 0; text-transform: none; }
  h3 { margin: 0; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: clamp(1.5rem, 8.6cqi, 2.25rem); line-height: 0.95; letter-spacing: var(--tracking-title); word-spacing: 0.04em; text-transform: uppercase; text-wrap: balance; overflow-wrap: break-word; }
  a { color: inherit; text-decoration: none; }
  a::after { content: ''; position: absolute; inset: 0; }
  a:focus-visible { outline: none; }
  a:focus-visible::after { outline: 4px solid var(--p-text); outline-offset: -8px; }
  .pt-rest { margin: 8px 0 0; font-size: var(--fs-body); font-weight: 600; line-height: 1.25; }
  .pt-blurb { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; line-clamp: 3; overflow: hidden; margin: 10px 0 0; font-size: var(--fs-body-sm); line-height: 1.42; color: var(--p-soft); }
  .pt-ctl { position: relative; z-index: 1; margin-top: auto; padding-top: 14px; }
  /* The one under the hand comes up a little, and its drawing nearer. */
  .pt:hover, .pt:focus-within { transform: translateY(-6px); transition-duration: 0.25s; transition-delay: 0s; }
  .pt:hover .pt-art :global(svg) { transform: scale(1.07); }
  .pt:hover h3 a { text-decoration: underline; text-decoration-thickness: 3px; text-underline-offset: 0.1em; }

  /* In a narrow one there is room for what kind of thing it is, and no more. */
  @container (max-width: 400px) { .pt-kind span { display: none; } }

  /* One or two have the width to put the drawing beside the words. */
  @media (min-width: 821px) {
    .few { flex-direction: row; min-height: clamp(260px, 44svh, 420px); }
    .few .pt-art { width: 40%; aspect-ratio: auto; }
    .few .pt-in { border-top: 0; border-left: 4px solid var(--p-text); padding: 22px 26px; }
    .few h3 { font-size: clamp(2rem, 5cqi, 4rem); }
  }
  /* A phone has a list of them, the drawing beside the words. */
  @media (max-width: 820px) {
    .pt { flex: 1 1 100%; flex-direction: row; }
    .pt-art { width: 31%; aspect-ratio: auto; }
    .pt-in { min-width: 0; padding: 12px 14px 14px; border-top: 0; border-left: 4px solid var(--p-text); }
    .pt-kind.pt-kind { margin-bottom: 7px; }
    .pt-kind span { display: none; }
    h3 { font-size: 1.375rem; }
    .pt-rest { margin-top: 5px; font-size: var(--fs-body-sm); }
    .pt-blurb { -webkit-line-clamp: 2; line-clamp: 2; margin-top: 6px; }
  }
</style>
