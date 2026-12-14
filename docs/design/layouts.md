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

## The fifteen stock layouts

| Layout | For | Regions (wide) | Main flow | Stacks under |
|---|---|---|---|---|
| `stream` | the default Report / Workbench: sections top to bottom, full bleed | one column | column | — |
| `column` | one centred column of panels and forms (the admin default) | one column | column | — |
| `companion` | detail pages: main + notes / metadata / related | `main │ aside` | column | 960px |
| `index` | documents and catalogues: a rail to steer by | `nav │ main` | column | 900px |
| `reader` | long reads: contents, text, notes | `nav │ main │ aside` | column | 1100px |
| `dashboard` | figures first, then panels side by side | one column | tiles | — |
| `ledger` | one big table, filters pinned above it | one column, sticky tools | column | — |
| `master-detail` | pick from a list, see the item | `nav (1) │ main (2)` | column | 900px |
| `workspace` | a tool filling the screen: list, canvas, inspector | `nav │ main │ aside`, full height | column | 900px |
| `gallery` | things recognised by sight: photos, files (/drive) | `nav │ main │ aside`, small tiles | column + `media` grid | 900px |
| `magazine` | a front page: one lead story large, two beside, the rest in thirds | one column | feature | — |
| `board` | work moving through stages | one column | lanes (sideways) | — |
| `timeline` | things in time order | `main │ aside` | spine | 960px |
| `compare` | options side by side, one equal column each | one column | compare | — |
| `story` | an explainer told in beats, head and body swapping sides | full bleed | alternate | — |

A layout is regions + a **main flow** (how `main`'s sections are arranged:
`column`, `tiles`, `feature`, `lanes`, `compare`, `spine` or `alternate`) + optional
**token overrides** (the gallery carries small tiles and a narrower rail). A "section" for
the flows is a direct child of `main` that is a `section`, `.band`, `.nm-sec` or
`article`; anything else in main runs full width. Lanes and compare put every child in its own
column, so a board's filters belong in `tools`.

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
  It suits settings and long documents, and works on the existing markup: a band's
  `SectionHead`, or an admin panel's `.nm-sec-hd`. Settings pages use it (John, 2026-12-12).

## Content grids (inside a section)

Use `.sr-grid[data-kind]` instead of a page-local `grid-template-columns`:

- `split`: two columns. `data-ratio` lead (3:2, the default), side (2:3), even, or a fixed
  column: `aside` (fixed second) and `rail` (fixed first), `--split-aside` wide. A component's
  own breakpoint rule can stack it earlier than the phone width (the split rules sit at one
  class of specificity). Uneven ratios snap to the nearest of these.
- `tiles`: as many equal cards as fit, at least `--layout-tile-min` wide. Add `data-fit`
  to stretch the cards when there are fewer than fit (auto-fit).
- `cols`: a fixed count, set with `--cols`. One column on a phone (760px and under) unless
  `--cols-phone` says more, as for a 2x2 of small figures.
- `split`: two unequal columns; `data-ratio` is `lead`, `side` or `even`.
- `pairs`: label/value rows.
- `deck`: ruled key figures.
- `media`: square, cropped thumbnails (a gallery's items).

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

Most pages get `<Layout>` from their frame, so they only need a registry line:

- `PageFrame`, `PageWrap` (admin) and `WelcomeFrame` take `head` / `tools` / `summary` /
  `nav` / `aside`;
- `HomeFrame` and `LegalPage` wrap their pages themselves.

Preview without editing: `?layout=reader&sections=side`, signed in as the owner. Anyone else
gets the page as the registry lists it, so a link cannot dress a page up as another.

Asking for a change: "Give /home/devices the ledger layout" means one line in
`page-layouts.ts`.

## The ratchet and the migration board

`scripts/check-design-system.mjs` counts, per file and per category, the ways a page is off
the system. Besides colour, radius, font, shadow and ch caps, it now counts **`grid`**: a
page-local `grid-template-columns` that arranges the page. A single column, `subgrid`, token
values, and a component's own anatomy (a content-sized track such as `1fr auto`, or a data
grid of 7+ columns such as a calendar, or a gutter: a fixed track of 140px or less beside
flexible ones, like a time, icon or label column in a row) don't count. A wider fixed track
is a sidebar and still counts. Tracks sized only by tokens, and 7+ tracks in all, don't count.
Nor does a row's anatomy: the grid of one item of a list or table (a `li`, `tr`, `button`
or `label`, or a class named `*-row`, `*-rows`, `*-hd` or `*-head`) with at least one track
of fixed size. It lays out one row's cells; the list the rows sit in still counts.

The illustration dialect: colour literals and text-width caps in the landing drawings
(`components/landing/`, except the account banner), the place, notes and sentence field
studies (`components/projects/{place,notes,sentence}/`) and `notes-paper/` are the drawing
itself and don't count. Every other category still does.

A grid that is flex on a wide screen and a grid at one breakpoint can still be an `.sr-grid`.
Give the flex rule its own `gap` (`.sr-grid`'s gap reaches flex children too) and set the
kind's tokens inside the breakpoint, including `--cols-phone`. A `ch` cap paired with
`text-overflow: ellipsis` is a truncation width and doesn't count as measure. Each category
only ever goes down.

Converting a grid: put `sr-grid` and a `data-kind` on the element, swap the rule's
`grid-template-columns` for the token (`--cols: 3` / `--layout-tile-min: 240px`), keep the
rule's own gap (state `gap: 0` if it had none, since `.sr-grid` brings one, even to a flex
element: only convert a class whose base rule is already a grid), and turn
breakpoint shapes into token overrides. A breakpoint's one-column override should set
`--cols: 1` too: it ties with `.sr-grid` on specificity.

`--update` lowers the floor and also writes `src/lib/design/system-report.json` (`--report`
writes only the report). That file feeds **/admin/estate/design-system** (the numbers, the plan
in order, and the next files to take at each step) and the design studio's "changes N pages".
The gate checks it is fresh (`npm run gate:design-report`, in `gate-structural.sh`): a change
that moves a page's grids, its layout or its counts fails until the report is regenerated with
`node scripts/check-design-system.mjs --report` and committed. `generatedAt` is not compared,
and the report is ordered by name throughout, so the same tree gives the same file anywhere.


## The design studio

`/admin/estate/design-system/studio` changes the system without a release. The owner reaches
it from the **cog** at the right of every bar (`DesignCog.svelte`, in SiteHeader, AdminTopNav
and the jkai HubHeader; byte-shared with SR-Drive and SR-Health), which opens the studio on
the page it was pressed on (`?page=/path`).

### Where a change goes

Every setting except page layouts and one-layout tokens is made in a **layer**. The whole site
is one; any **part of the site** (a section or nav room item: a route and everything under it),
**every page of one kind** (a route id such as `/blog/[slug]`) or **one page** (a path) can
carry its own over it (`scopes`). The bar at the top of the panel picks the layer; each field
falls through to the layer below when it is unset, and the most specific layer wins (part of
the site by depth, then a route's pages, then one path). Accents saved per section before
scopes (`pageAccents`) are read as section scopes. When the preview leaves the chosen part of
the site, the choice narrows (the same kind of part here, else this page), never widens to
every page.

### What a layer can set

- **Theme:** whole looks (a scheme, a type pairing and the finish in one press) and twelve
  colour schemes (`$lib/design/themes`), each a light and a dark palette with an accent and a
  second colour. Paper grain strength. Sitewide only: the ground a first-time visitor sees.
- **Colour:** the accent and the second colour (`--accent-ink`) per ground: day for paper,
  night for every dark ground (the night theme, jkai and reading night, ink bands). The
  highlighter (selected and `<mark>` text), wash strength (the accent tints), and the five page
  colours by hand: page, cards, text, top bar, top bar text. Lines, muted text and shades are
  mixed from these (`paletteVars`), and contrast is shown as you go.
- **Type:** pairings, a face per role (`--font-display`, `--font-body`, `--font-mono`) from a
  fixed list loaded from Google Fonts (already in the CSP), headline weight and tracking.
- **Grid tokens,** one slider each: `--page-max-wide` (page width), `--layout-gap`, `--tile-gap`, the section types
  (`--layout-card-min`, `--layout-figure-min`, `--layout-chip-min`, `--layout-picture-min`,
  `--layout-label`, `--layout-trio-start`, `--layout-trio-end`), `--layout-rail`,
  `--layout-aside`, `--layout-panel-min`, and the split and side-heading ratios. `GRID_TOKENS`
  in `src/lib/design/studio.ts` is the one list: each token's stock value, the sheet that
  declares it, and its slider in plain words (`studio.test.ts` fails if a stock value and its
  sheet disagree). `--layout-tile-min` is not a control: it follows the cards size.
- **Tokens inside one layout:** while changes go to every page, with a page on `<Layout>` in the preview, the Sizes tab offers
  "Only <layout> pages", and the same sliders then change only the pages wearing that layout
  (`layoutTokens`). A cards size given to one layout restates
  `--layout-tile-min: var(--layout-card-min)` there, because a custom property resolves where it
  is declared and the root's would otherwise win.
- **Text size and room,** one number each (`SCALES` in `studio.ts`), multiplying a family of
  tokens rather than a slider per token: body text (`--fs-body-lg` to `--fs-label-xs`, 100 to
  130%, larger only, because smaller would take labels under the 12px floor and make phones zoom
  into forms), headings and big numbers (`--fs-title-*`, `--fs-figure`, `--fs-display-*`,
  `--fs-num-*`, 80 to 125%), and room around sections (`--gutter`, `--band-y-*`, `--head-gap`,
  `--card-gap`, `--split-gap`, `--tile-pad*`, `--panel-pad`, `--panel-gap`, 70 to 130%). A scale
  is a bounded number (`isScale`); each stock value is scaled as written (`clamp(28px, 3.6vw,
  46px)` at 110% is `clamp(30.8px, 3.96vw, 50.6px)`) and 100% writes nothing. They reach what
  reads the tokens: about three quarters of the site's font sizes, and every band, cover and
  section head. A size written as a literal does not move. Two contexts in `sr-layouts.css` set
  their own `--fs-title-section` and keep it. Not offered: the raw `--sp-*` scale (six
  declarations read it, so a slider would move almost nothing) and corner radius (fixed at 0,
  2px and 100px by the house rules, and mostly written as literals). A section or page can set a
  scale back to 100% to undo the site's.
- **Each page's layout,** over the registry in `page-layouts.ts` (per page already, not layered).

Each control shows the pages it reaches, computed from the report's per-page grid use (a
page's own `.sr-grid` kinds and its imports', dynamic `import()` included).

The preview draws the draft on any site page at 1440/1100/820/390, on the page's own ground or
forced to night or paper; "As designed" puts back the theme the page had. A draft not yet
published is kept in the browser (`localStorage`) and offered back on the next visit; leaving
with one asks first.

The page picker (`PagePicker.svelte`, a search box over a listbox, grouped by room) lists every
page in the report the preview can show, and under it the ones it cannot, with why
(`src/lib/design/studio-pages.ts`; `studio-pages.test.ts` checks both and that no two names are
the same). Names follow the nav: the section, then the page's own nav label or plain words for
the rest of its path ("House · Wish list", "Writing · One post"); where two would still match,
the path is added. A dynamic page is previewed with a real item, the newest of its kind
(`studio-pages.server.ts`), and is left out while there is none. The picker chooses a route;
the preview loads the item's address. Left out:

- **`/login`** never opens in a frame, and **the studio** does not open in its own preview.
- **Private links** (`/app/[code]`, `/welcome/[code]`, `/install/[token]`, `/follow/[token]`,
  `/blog/preview/[token]`, `/deepdive/share/[token]`): a real one would put a live secret in a
  URL, and some are spent by opening.
- **Pages another app serves** (`docs/module-ownership.json`, today `/projects/hex`): the
  studio's settings do not reach them.
- **Games** are not in the report at all.

The cog's `?page=` is taken only as a path on this site and matched to its route, so a blog
post opens with that post in the preview; a page the preview cannot show opens the home page
with a line saying why.

**Admin pages in the preview.** Admin and sign-in pages refuse to be framed: `X-Frame-Options:
DENY` *and* `frame-ancestors 'none'`. The second matters: every page carries the site CSP's
`frame-ancestors 'self'`, which browsers obey instead of `X-Frame-Options`, so until 2026-12 the
DENY was ignored and any same-origin page could frame them. `$lib/server/frame-policy.ts` makes
the decision (a pure function, tested whole) and `hooks.server.ts` applies it. The one opening:
an admin page (never `/login`, never the studio) may be framed by this origin when the request
is the owner's, carries a valid studio frame ticket (`?sr_frame=`, `$lib/server/frame-ticket.ts`:
HMAC under `AUTH_SECRET` over a purpose, an expiry and a nonce, ten minutes, the same shape as
`preview-ticket` and `vnc-ticket`), and the browser marks it a same-origin iframe load
(`Sec-Fetch-Dest: iframe`, `Sec-Fetch-Site: same-origin`). That response is sent with
`Referrer-Policy: no-referrer`. The studio's load mints the ticket for the owner only and
renews it every four minutes (`?/frameTicket`).

Why that is safe against the content this origin serves:

- **Generated apps, rendered web pages (`/api/webframe/render`) and Drive files** are served
  with CSP `sandbox` and no `allow-same-origin`: an opaque origin, which fails
  `frame-ancestors 'self'` even holding a valid ticket, and has no session.
- **Builder previews** are on their own origins (`preview-528x.` hosts), which `'self'` does
  not match.
- **First-party bundles, `static/` and the extracted apps** run as same-origin script with the
  owner's session. They could already call any admin action directly, so a frame gives them
  nothing; without a ticket they are refused like anyone else.
- A ticket opens nothing on its own: the owner's session is checked on the same request.

A link followed inside an admin preview is usually a client-side navigation and needs no
ticket. A full load of an admin page is refused; the studio sees the refusal (the frame's
document is unreadable), renews the ticket and loads that page once, and otherwise shows its
own message in place of the browser's error page. The probe behind "What changes this page"
only writes a `<style>` element and reads layout, and "Point at something" swallows the click
(`preventDefault`, `stopPropagation` in the capture phase), so neither can press a button or
submit a form in a previewed admin page.

**Ask the session before the response exists.** The owner and ticket checks run in
`studioFrameHandle` (`$lib/server/frame-handle.ts`), between the Auth.js handle and the route,
and the header layer only reads what it stored. #1375 asked `locals.auth()` after `resolve()`:
Auth.js re-sets the session cookie on that call, SvelteKit throws "Cannot use `cookies.set(...)`
after the response has been generated", and the owner check read the throw as "not the owner".
Every framed admin page was refused in production, while the dev server's private-address
bypass hid it. A refused request carrying a ticket logs one line,
`[frame] refused <path> for the design studio preview: <why>` (ticket invalid or expired, not
the owner, or the wrong `Sec-Fetch-Dest` / `Sec-Fetch-Site`), never the ticket. The studio's
message says which cause it can see (no ticket issued, renewal failed, or turned down by the
server) and links to the page in its own tab.

The preview frame is created after hydration. A server-rendered frame can finish loading before
hydration, and Svelte replays that load through an inline `onload` attribute, which the
production CSP blocks, so the studio never learnt about the first load.

"What changes this page" (on by default, remembered in the browser; "Everything" is the other
half of the switch) narrows the panel to the page in the preview, and says how many settings it
hides. It follows a link clicked inside the preview (a client-side navigation fires no load
event, so the studio watches the preview's location; a dynamic page goes by its route,
`/blog/[slug]`), the layout chosen in the draft, the device width and the one-layout switch.

- **Sizes.** The preview is asked, not the report: once per page, layout, width and scope, each
  spacing token is pushed to its slider's two ends as the studio would apply it, and a token
  shows if any rendered grid, or flex row with a gap, or a child of one, moved. Each token is
  measured against the page at rest just before it, with transitions off, and put back before
  the browser paints, so nothing flickers; a page still drawing is looked at again. The report
  decides until that has run (`studio-filter.ts`). It reads the page as it is on screen: a grid
  inside a closed `<details>`, or one a click would show, does not count, and the narrower
  widths drop what stacks. Text size and room always show. "Point at something" shows a hidden
  control it finds.
- **Colour, Theme and Type** show the chosen layer and what it wears from the layers below,
  so nothing there is hidden.
- **Layout.** Only this page's layout; other pages and the layout-by-page list are under
  "Everything".

Saved settings live in `app_settings` (`design.studio`) with the last ten versions. The root
layout resolves the layers for the page and writes them as one `<style id="sr-studio">`
(`studioCss`; values validated to hex colours, numbers, font ids and CSS lengths) plus a font
`<link>` (`fontsHref`), and `<Layout>` reads the page layouts and layout tokens
(`layoutStyleDecls` in `layouts.ts`).

The phone breakpoint (760px) is a media query and cannot be a token.

### Making it permanent

What the studio publishes is laid over the code, which still holds the original values: two
sources of truth until the published values move into the code. The History tab's "Make it
permanent" lists them in plain words and downloads them as a file (`permanentExport` in
`studio.ts`). In a checkout:

```bash
node scripts/studio-make-permanent.mjs design-studio-2026-12-13.json --dry-run
node scripts/studio-make-permanent.mjs design-studio-2026-12-13.json [--infra ../SR-Infra]
```

It edits `sr-layouts.css` (grid tokens), `layouts.ts` (a layout's tokens), `page-layouts.ts`
(layouts, then regenerates the report) and the stock values `studio.ts` and `themes.ts` keep. Each edit names
the value it replaces; if the code has moved since the export, nothing is written. The accent,
`--tile-gap`, the page width, and the sizes a text or room scale comes to belong to SR-Infra's
`design/tokens.json`, which SR-Health and the iOS app
share, so they change only with `--infra <SR-Infra checkout>`: the script edits `tokens.json`,
rebuilds it and copies `design/dist/sr-tokens.css` here (commit SR-Infra too), and moves the
night accent's copy in `app.css` and the studio's own record of each value with it. A fluid size
is `{ css, swift }` there: the web value moves, the app's stays. Anything set for one part of the site or one page,
and the palette, second colour, type, highlighter, wash strength, grain and first-visit ground,
have no place in the code yet and stay studio settings: the file lists them.

Then run the tests and open a pull request. **Once that release is live, open the studio,
choose "Start again from the original design" and publish:** the site looks the same, and the
values now come from the code alone.


## Section types

What a grid of tiles holds sets how narrow a tile may get. Each kind has its own token,
and the design studio has a slider for each:

| Type | Token | Default | Holds |
|---|---|---|---|
| Cards | `--layout-card-min` | 280px | projects, posts, trips, panels (`.sr-grid` tiles and `.grid` by default) |
| Figures | `--layout-figure-min` | 160px | stat tiles, short facts |
| Small tiles | `--layout-chip-min` | 150px | tags, keys, steps |
| Pictures | `--layout-picture-min` | 168px | galleries, image grids, the `media` kind |
| Label column | `--layout-label` | 180px | a label beside its text (`labelled` kind) |
| Three panes | `--layout-trio-start` / `--layout-trio-end` | 220 / 300px | list, main, side (`trio` kind) |

A tile grid picks its type with `--layout-tile-min: var(--layout-figure-min)` (never a
pixel value: a literal size escapes the studio). `--layout-tile-min` itself defaults to
the cards token. A grid written by hand can use the tokens directly:
`repeat(auto-fit, minmax(min(100%, var(--layout-card-min)), 1fr))`.


## Fixed colours

A few things must not follow the theme or the studio's accent: print (ink on white
paper), the white behind a QR code or a framed document, a video's letterbox, the owner's
sticky note on a post, and the reading-night site bar. They use the named fixed colours in
`sr-system.css` (`--fixed-paper`, `--fixed-black`, `--fixed-ink`, `--fixed-cream`,
`--fixed-rule`, `--fixed-petrol`), never a literal, so every exception is in one place.

StatDeck (both of them) takes `size="figures" | "chips"`, not a pixel width.
