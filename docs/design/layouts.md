# Layouts — the site's grid system

Companion to `design-system.md` (decisions D1–D11). Specimen: `/design/layouts` (owner only).

## The idea

A page names its parts once, as **regions**:

| Region | What goes in it |
|---|---|
| `head` | the CoverBand or TitleBand (always full width, above the grid) |
| `tools` | filters, search, view switches, actions |
| `summary` | the key-figure deck |
| `nav` | contents, a list to pick from, filters, sub-pages |
| `main` | the sections (the children) |
| `aside` | notes, metadata, related, an inspector |

A **layout** decides where the regions sit. Every layout speaks the same region names, so
a page can wear any of them. **Changing a page's layout is one line in
`src/lib/layout/page-layouts.ts`; the page does not change.**

## The eight stock layouts

| Layout | For | Grid (wide) | Stacks under |
|---|---|---|---|
| `stream` | the default Report / Workbench: sections top to bottom, full bleed | one column | — |
| `companion` | detail pages: main column + notes / metadata / related | `main │ aside` | 960px |
| `index` | documents and catalogues: a rail to steer by | `nav │ main` | 900px |
| `reader` | long reads: contents, text, notes | `nav │ main │ aside` | 1100px |
| `dashboard` | figures first, then panels that tile two-up or more | one column, main tiles | — |
| `ledger` | one big table, filters pinned above it | one column, sticky tools | — |
| `master-detail` | pick from a list, see the item | `nav (1) │ main (2)` | 900px |
| `workspace` | a tool filling the screen: list, canvas, inspector | `nav │ main │ aside`, full height | 900px |

The area maps are data in `src/lib/layout/layouts.ts`. `resolveAreas` fits a layout to the
regions a page has: an unused column closes up, a missing cell is taken by its neighbour,
and a region the layout has no place for gets a full-width row. Every combination is tested
(`layouts.test.ts`). `index` and `reader` build a **contents rail automatically** from the
page's section heads when the page gives no `nav`.

## Section styles

How a section's head sits against its body. Each layout has a default; the registry can
override it per page.

- `split`: title on the left, strap on the right (the stream default).
- `stacked`: strap under the title.
- `side`: the head takes a left column and stays in view while the body runs on the right.
  It suits settings and long documents, and works on the existing band markup.

## Content grids (inside a section)

Use `.sr-grid[data-kind]` instead of a page-local `grid-template-columns`:

- `tiles`: as many equal cards as fit.
- `cols`: a fixed count, set with `--cols`.
- `split`: two unequal columns; `data-ratio` is `lead`, `side` or `even`.
- `pairs`: label/value rows.
- `deck`: ruled key figures.

## Re-theming centrally

All proportions are tokens at the top of `src/lib/styles/sr-layouts.css`:

- `--layout-rail`, `--layout-aside` and `--layout-gap`;
- `--layout-panel-min` and `--layout-tile-min`;
- the split ratios.

Change one and every page on `<Layout>` follows. Later this block moves into SR-Infra
`tokens.json` with the rest.

## Using it

```svelte
<Layout>
  {#snippet head()}<CoverBand … />{/snippet}
  {#snippet tools()}…filters…{/snippet}
  {#snippet aside()}…notes…{/snippet}
  <section class="band">…</section>   <!-- main -->
</Layout>
```

Most pages get `<Layout>` from their frame (`LegalPage` and `HomeFrame` so far), so they only
need a registry line. Preview without editing: `?layout=reader&sections=side`.

Asking for a change: "Give /home/devices the ledger layout" means one line in
`page-layouts.ts`.
