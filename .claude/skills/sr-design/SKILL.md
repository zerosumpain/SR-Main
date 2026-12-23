---
name: sr-design
description: Use when building or restyling ANY page/component in strange_rambling_svelte — new UI, admin/JKAI pages, project pages, modals/overlays, or when choosing fonts, colors, spacing, or layout. Also when asked to "tidy", "match the site", or redesign.
---

# SR design system — apply, don't invent

Warm-brutalist system. Source of truth: `docs/design/design-system.md` (the rules, D1 on), the tokens in `src/lib/styles/sr-tokens.css` (GENERATED: change SR-Infra's `design/tokens.json` and rebuild, every app carries a copy) and the parts at `/design`. John restyles the site himself in the design studio (`/admin/estate/design-system/studio`), which moves those tokens, so a typed size, colour, radius or font is one he cannot change. Read the rules and a reference page BEFORE proposing any visual choice.

## Fonts (never invent new ones)

| Token | Font | Role |
|---|---|---|
| `--font-display` | Inter ExtraBold (800) | headlines, titles, tile figures |
| `--font-brand` | see the token | 'sr.' brand mark, lowercase wordmark |
| `--font-body` / `--font-sans` | Atkinson Hyperlegible Next | everything you read: sentences, table cells, buttons with a verb. Chosen on 2026-12-21 because John found normal text hard to read |
| `--font-mono` | JetBrains Mono | labels of up to four words, figures, ids, code. If it has a verb it is body text |

Sizes come from the `--fs-*` scale. Text fills its column: no `ch` or `rem` caps.

**Exception — jkai runs on Segoe UI.** Inside `/jkai` (the hub shell and every
sub-page) `--font-body` is redefined to a Segoe UI stack: it is an application
surface, not editorial. This is DELIBERATE (John, 2026-08-29) — do NOT "fix" it
back to the site's body face. The override is the `body:has(.jkai-root)` / `body:has(.jkai-runner)`
block in `src/app.css`; it is keyed on `<body>` because jkai modals portal out of
`.jkai-root`, and it lives in `app.css` because Svelte's scoped-CSS pruner deletes
a `:has()` matching another component's child. Only the body token moves —
`--font-display` and `--font-mono` are unchanged, and the rest of the site keeps
its own. No `@font-face`: Segoe UI is not licensable for web embedding, so
non-Windows clients fall through the stack.

## Palette (CSS vars, never hex-invent)

Night is the default theme and paper the other; both are designed, so name the token and never the hex. Ground `--bg`; words `--text-primary/secondary/muted`; burnt orange `--accent` for fills, rules and marks, but **`--accent-text` for orange WORDS** (the plain accent is too faint on paper); petrol `--accent-ink`; status `--success`, `--warn`, `--error`. Corners, card style and line width are the studio's: read `--radius-card`, `--radius-control`, `--radius-field`, `--card-shadow`, `--border-w`. As designed they are square and flat. SVG icons, not emoji.

## Reference pages (copy structure, not vibes)

- **Admin/JKAI pages** → model on `src/routes/admin/content/blog/+page.svelte`: `.page-hdr` (`.kicker` mono eyebrow, display h1, `.sub`, `.back-link`, 2px bottom border) → `.nm-sec` sections with `.nm-sec-hd` + `.sr-label-tight` → `.nm-text-input` inputs → `.nm-save-btn` primary → `.row-link` (+ `.danger`) row actions.
- **Canvas/tools** → `src/routes/jkai/canvas/+page.svelte`.

## Navigation — one bar, every page (non-negotiable)

Full principle: `docs/design/navigation.md`. The short version:

```
[⌂] [Room ▾] [← parent] [ Section ] [ sub-nav cells … ] ······· [jkai] [ right slot ]
```

The room cell (`RoomMenu`) names which of the five rooms the page is in (Show,
Life, Know, Make, Run; `ROOMS` in the manifest; NAVIGATION on `/`) and opens the
map. There is ONE cell and ONE menu: no per-room dropdowns (John, 2026-11-23).
A new top-level destination is one row in one room; never a child of the jkai
cell.

The map (`NavMap`) is that menu: hover the home icon or the room cell, press
the cell, or press `/`. Empty it shows Most used (the owner's, counted on
the server across devices), Lately and all five rooms, with today's counts from
`/api/nav/pulse` beside the places that have something to say; typed in, it goes
to a matching page or hands the line to jkai. It knows the manifest
(`src/lib/nav/go.ts`) and, for the owner, every admin page and project. A new
bar wires its home icon with `homeHoverOpen` / `mapHoverLeave` from
`$lib/nav/nav-map.svelte`.

Every page wears this, in this order. Building a new page:

1. `src/lib/nav/site-nav.ts` is the ONLY thing that decides where "up" is —
   usually a new page inherits its section and needs no entry. **Never
   hand-write a back link.**
2. The family shell normally renders the bar already (`PageFrame`,
   `PageHeader`, `HubHeader`, `AdminTopNav`; all are `SiteHeader` underneath).
   A project passes `own`, its pages as `items` and its controls as `right`. A standalone
   page mounts `SiteHeader` as the FIRST element of its markup — a sibling above
   the page wrapper, never inside a scroll container.
3. Read the path with `currentPath()` / `currentIsOwner()` from
   `$lib/nav/page-path`, never `page.url` from `$app/state` (it throws outside a
   request and kills component tests).

`tests/lib/nav/` fails the gate if a page has no bar and no reasoned entry in
`CHROME_EXCLUSIONS`, if a back link points at a non-existent or chrome-less
route, or if more than one sub-nav cell lights.

Do not: hand-roll a `← Back` link (the bar owns it); publish a `pageMenu.back`
that skips levels; offer a signed-out visitor an `ownerOnly` destination; derive
nav from the route tree (it resurrects `/projects/landgrab`); draw a second bar
for a project; assume 48px (use `var(--site-nav-height)`).

The bar is INK in both themes and drawn like the posters: heavy display type,
flat blocks, no hairlines, no small capitals. Colour means "you are here" and
comes from `pageGround()`. Text is `--chrome-ink`, accent is
`--accent-on-dark`. Rules and the project recipe: `docs/design/navigation.md`.

## Modals / overlays (recurring trap)

- Panel background must be OPAQUE: `--surface-elevated` (#e8dece) or `--bg`. `--card-bg` is a 7%-opacity tint (fine inline, transparent as a modal) — same for `--bg-section`/`--surface-overlay`. Make `position: sticky` table headers opaque too.
- Portal to `<body>`; parent mounts/unmounts via `{#if open}`. Do NOT use the shared `$lib/canvas/portal` action for mount/unmount modals — its `destroy()` re-appends the node and resurrects the overlay (stuck-open modal, dead ✕/Escape). Use a local action: `document.body.appendChild(node)` + `node.remove()` on destroy. See `OpenRouterModelPicker.svelte`.
- In-modal tables: `table-layout: fixed` + `<colgroup>`; never `display:flex` on a `<td>`.

## Hard rule

When redesigning any page, mirror the FULL system sitewide — no selective reconciliation, no one-off palettes. If a needed pattern is missing, extend from the reference pages and tokens, don't freelance.
