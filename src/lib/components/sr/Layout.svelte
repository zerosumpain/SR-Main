<script lang="ts" module>
  import { getContext } from 'svelte';

  export interface ContentsEntry {
    id: string;
    label: string;
    kicker: string;
  }
  const CONTENTS = Symbol('sr-layout-contents');

  /**
   * For SectionHead: register a head so an `index` / `reader` layout can list
   * it as the page's contents. Returns the id to put on the heading (the one
   * given, or one made from the title), or undefined outside a Layout.
   */
  export function registerContents(entry: { id?: string; label: string; kicker: string }): string | undefined {
    const list = getContext<ContentsEntry[] | undefined>(CONTENTS);
    if (!list) return entry.id;
    const base =
      entry.id ??
      entry.label
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 48);
    let id = base || 'section';
    if (!entry.id) for (let n = 2; list.some((e) => e.id === id && e.label !== entry.label); n++) id = `${base}-${n}`;
    if (!list.some((e) => e.id === id)) list.push({ id, label: entry.label, kicker: entry.kicker });
    return id;
  }
</script>

<script lang="ts">
  // The page grid. A page hands its parts over as regions — `head`, `tools`,
  // `summary`, `nav`, `aside`, and `main` as the children — and this picks
  // where they go from the stock layouts (`$lib/layout/layouts.ts`), choosing
  // the layout from `$lib/layout/page-layouts.ts` by route. The page never
  // names a grid, so changing its layout is a one-line edit there.
  //
  // `?layout=` and `&sections=` on the URL preview another layout, for the
  // owner only.
  import { setContext, type Snippet } from 'svelte';
  import { page } from '$app/state';
  import {
    LAYOUTS,
    isLayoutName,
    isSectionStyle,
    layoutStyleDecls,
    resolveAreas,
    type LayoutName,
    type Region,
    type SectionStyle,
  } from '$lib/layout/layouts';
  import { DEFAULT_LAYOUT, PAGE_LAYOUTS } from '$lib/layout/page-layouts';
  import type { StudioSettings } from '$lib/design/studio';

  interface Props {
    /** Force a layout (the specimen page). Pages leave this to the registry. */
    layout?: LayoutName;
    sections?: SectionStyle;
    /** The frame's default when the route is not in the registry. */
    fallback?: LayoutName;
    head?: Snippet;
    tools?: Snippet;
    summary?: Snippet;
    nav?: Snippet;
    aside?: Snippet;
    /** Mark the main region as the page's <main> landmark, for a frame that
     *  had a <main> of its own around its children. A page that keeps its own
     *  <main> inside leaves this off: one landmark per page. */
    landmark?: boolean;
    children: Snippet;
  }

  let { layout, sections, fallback, head, tools, summary, nav, aside, landmark = false, children }: Props = $props();

  const contents: ContentsEntry[] = [];
  setContext(CONTENTS, contents);

  // `page` throws outside a request (component tests, a canvas embed) and
  // `url.searchParams` throws on a prerendered page: both just mean "no
  // route, no preview", so the frame's default layout applies.
  function routeId(): string {
    try {
      return page.route?.id ?? '';
    } catch {
      return '';
    }
  }
  // The preview is the owner's (the design studio's frame, the specimen
  // page): a visitor's `?layout=` is ignored, so a link cannot dress a page
  // up as something it is not. `isOwner` is the root layout's, false on a
  // prerendered page.
  function preview(key: string): string | null {
    try {
      if (page.data?.isOwner !== true) return null;
      return page.url.searchParams.get(key);
    } catch {
      return null;
    }
  }

  /** The owner's design studio settings (root layout data), if any. */
  function studio(): StudioSettings | null {
    try {
      return (page.data?.designStudio as StudioSettings | undefined) ?? null;
    } catch {
      return null;
    }
  }

  const choice = $derived.by(() => {
    const chosen = studio()?.pageLayouts?.[routeId()];
    const listed = (isLayoutName(chosen) ? { ...PAGE_LAYOUTS[routeId()], layout: chosen } : null) ??
      PAGE_LAYOUTS[routeId()] ?? (fallback ? { layout: fallback } : DEFAULT_LAYOUT);
    const q = preview('layout');
    const qs = preview('sections');
    const name: LayoutName = layout ?? (isLayoutName(q) ? q : listed.layout);
    const def = LAYOUTS[name];
    const style: SectionStyle = sections ?? (isSectionStyle(qs) ? qs : (listed.sections ?? def.sections));
    return { name, def, style };
  });

  /** Index and reader list the page's section heads when it gives no nav. */
  const autoContents = $derived(!nav && (choice.name === 'index' || choice.name === 'reader'));

  const resolved = $derived.by(() => {
    const present = new Set<Region>(['main']);
    if (tools) present.add('tools');
    if (summary) present.add('summary');
    if (nav || autoContents) present.add('nav');
    if (aside) present.add('aside');
    return resolveAreas(choice.def, present);
  });

  const style = $derived(
    resolved.areas
      ? `--layout-areas: ${resolved.areas}; --layout-columns: ${resolved.columns}; --layout-rows: ${resolved.rowTracks}`
      : '',
  );
  const tokens = $derived(layoutStyleDecls(choice.name, studio()?.layoutTokens?.[choice.name]).join('; ') || undefined);
  const sticky = (r: Region) => choice.def.sticky.includes(r) || undefined;
</script>

<div
  class="sr-layout"
  data-layout={choice.name}
  data-sections={choice.style}
  data-shape={resolved.areas ? 'areas' : 'column'}
  data-bleed={choice.def.bleed || undefined}
  data-fill={choice.def.fillHeight || undefined}
  data-flow={choice.def.flow}
  style={tokens}
>
  {#if head}<div class="sr-region" data-region="head">{@render head()}</div>{/if}
  <div class="sr-layout-body" {style}>
    {#if tools}<div class="sr-region" data-region="tools" data-sticky={sticky('tools')}>{@render tools()}</div>{/if}
    {#if summary}<div class="sr-region" data-region="summary">{@render summary()}</div>{/if}
    {#if nav}<div class="sr-region" data-region="nav" data-sticky={sticky('nav')}>{@render nav()}</div>{/if}
    <div class="sr-region" data-region="main" role={landmark ? 'main' : undefined}>{@render children()}</div>
    {#if autoContents}
      <div class="sr-region" data-region="nav" data-sticky={sticky('nav')}>
        {#if contents.length}
          <nav class="sr-contents" aria-label="Contents">
            <p class="sr-contents-kicker">Contents</p>
            <ol>
              {#each contents as c (c.id)}
                <li><a href="#{c.id}"><span class="sr-contents-k">{c.kicker}</span>{c.label}</a></li>
              {/each}
            </ol>
          </nav>
        {/if}
      </div>
    {/if}
    {#if aside}<div class="sr-region" data-region="aside" data-sticky={sticky('aside')}>{@render aside()}</div>{/if}
  </div>
</div>
