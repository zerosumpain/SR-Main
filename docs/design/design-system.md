# The design system — how to move a page onto it

The /health grammar, applied sitewide. Spec and decision log: Drive
`Architecture/2026-12-12-sitewide-design-system-from-health-r2.md`. Specimen: `/design`
(owner only) renders every part in both themes.

## The decisions (do not re-litigate)

| No. | Rule |
| --- | --- |
| D1 | Every page is a **Report** (`CoverBand` → lettered `SectionHead`s → bands) or a **Workbench** (`TitleBand` → optional jump row → cards). |
| D2 | Lettered kickers (`A / PEOPLE`) on Reports only. A Workbench uses plain kickers. |
| D3 | **Corners, card style and line width come from the design studio; as designed, corners are square and cards flat.** A card, panel, tile or picture reads `--radius-card`, a button `--radius-control`, a box you type in `--radius-field`; a card also reads `--card-shadow`, and lines `--border-w`. Never type a radius or a shadow. Pills (read-only tags) are 100px, dots 50%. |
| D4 | A selected state is an **ink** fill (`--text-primary` ground, `--bg` text). Accent means now / live / primary signal, never "selected". |
| D5 | One filled ink button per view (`.cta`) for the committing action; everything else is a ghost (`.btn`). Accent is never a button fill. The studio may restyle the main button (`--cta-*`); a page never does. |
| D6 | Reports have no cards (bands and hairlines). Workbenches use the one `.card`. |
| D7 | **Night by default**, one toggle in the site bar. A page takes the theme once its insides are all tokens. |
| D8 | A dialect may restyle content, never chrome. Kept: field-study serif, the blog post body (notes-paper), jkai's Selawik body, game boards, and the /projects views (posters / sentence / place / notes, one for everyone, set at `/admin/content/hero`; the posters are the site's own look, the other three are dialects). Their ink covers use `--chrome-bg`/`--chrome-ink` so they stay ink at night. Folded: Engine Room's `--er-*`, Trips (now a Workbench). |
| D9 | Pages name font ROLES (`var(--font-display|body|mono|code|brand|read)`), never a face. Mono is for labels of up to four words, figures, ids and code: if it has a verb, it is body text. Orange as WORDS is `--accent-text`, which passes on paper; `--accent` is for fills, rules and marks. |
| D10 | The landing page (`/`) is one wall of posters, one figure each, and each is cut out of the last as the page is scrolled (`components/now/`, `lib/now/cuts/`). Their flat palette is the site's (D12). The drawing IS the count: a figure that is not in is a dash with a reason, never a nought. Without motion they are plain posters, one under another. Once somebody has scrolled down and stopped for 2 seconds it goes on by itself, 5 seconds a poster, with a line along the foot of the window filling up to say when; any scroll, press or key stops it (`lib/now/cuts/onward.ts`, John, 2026-12-24). `/projects` hangs on the same wall but scrolls as an ordinary page: its cuts are off until "Scroll effects" on the cover is pressed (John, 2026-12-22). What a visitor may see is decided in `lib/now/now.ts` and `+page.server.ts`; `/api/landing/vitals` never says when the owner is using jkai. `/news` hangs on the same wall without the cuts, because it is a page to work: the top five on one split-flap board, and the rest as lines of the same flaps and lamps drawn in CSS (`routes/news/`). |
| D11 | **Text fills its column** (John, 2026-12-12: "responsive, full width text"). No `ch`/`rem` cap on prose, ledes, straps or notes. To shorten a line, narrow the COLUMN it sits in (a grid cell, a two-column head), never the text. Page wrappers use `--page-max`, forms included (capture, trips, wish list): a page is never one narrow column in the middle of the screen. Admin `PageWrap`'s `standard`/`wide` both resolve to `--page-max`. A Full-width blog post with no sidenotes or floated figures closes its empty note column. Caps stay only on layout, dialogs and the sign-in box: a truncated table cell, an input, a tooltip, a label inside a drawing. The blog post's reader control keeps Narrow / Medium as a choice; Full is the default. |
| D12 | **The front page's palette and type are the site's** (John, 2026-12-22: "the new palette from the mainpage i want to flow through the site, as well as the font choices"). A page opens on a flat colour, its section's own, in type set as a poster's: see Grounds below. Colour is for openers, posters and tiles; the page under them stays night or paper, so it can be read. No gradient, shadow or texture on a ground. |

## The parts

- `$lib/components/sr/PageFrame.svelte`: `type="report|workbench"`, `path`, `themed` (default
  true), `navBack`, `footer`, `note`, `footerAction`. The site bar, grain, ink footer and the
  theme. Use this instead of `HealthShell` / `PageHeader` for a page.
- `SrScope.svelte`: just the `.sr-page` fence and the theme, for a section's own shell
  (AdminShell).
- `CoverBand.svelte` (Report opener; stands on its section's ground, and its title grows to fill the page): `ground`, `kicker`, `title: string[]`, `strap`, `live`, `deck: StatTile[]`.
- `TitleBand.svelte` (Workbench opener; the same ground, kept slim): `ground`, `kicker`, `title: string[]`, `strap`, `summary: StatTile[]` (≤4), `aside` snippet.
- `SectionHead.svelte`: `kicker`, `title: string[]` (one entry per line), `strap`, `dark`, `level`, `id`, `aside`. Title and strap are two equal columns, and the strap fills its own (`strapCh` is ignored since D11).
- `StatDeck.svelte`: `tiles: { label, value, unit?, sub?, tone?: 'good'|'down'|'lit', href? }[]`, `dark`, `min`.

### Grounds (`src/lib/styles/sr-grounds.css`)

`data-ground="petrol"` on an element makes it a flat colour with everything on it set to
match: words, quieter words, two marks and a line (`--p-text --p-soft --p-mark --p-mark2
--p-line`), and the site's own names for them, so a button or a link inside needs no telling.
Seven grounds: `ink cream orange petrol pale olive sky`. Eleven paints for drawings: `--c-ink
cream paper orange burnt rust petrol deep pale olive leaf`. All are made from tokens, so the
studio moves them; `ink` and `cream` change places with the theme.

- **Which colour a page opens in** is `$lib/design/grounds.ts`, by address: one list, read by
  `CoverBand` and `TitleBand`. An address that isn't in it opens on plain ink. `ground` on the
  opener overrides it (`null` for ink). The studio (Posters) can give a section or a page another,
  and the nearer address wins. Read it with `pageGround()` (`$lib/design/page-ground`), which knows
  the studio's choice; `groundFor(path)` alone does not.
- **Words are `--p-text` or `--p-soft`, never a mark.** Orange on petrol is a good disc and a
  poor sentence.
- **Type:** `--fs-title-poster --tracking-title --lh-title` for a cover, `--tracking-heading` at
  a section's size, `--fs-poster-figure` for a figure on a ground, which stands bare under a 4px
  rule. `$lib/design/word-width` says how wide a word is before a browser has seen it, to set it
  as wide as its column. Write the width as `--em: {emVar(…)}`, which allows for the headline face
  the studio has chosen (`--display-fit`), and never type the weight or the spacing of a title:
  `--font-display-weight` and `--tracking-title` are the poster's own values.
- **Projects** open in the colour their tile has on `/projects`
  (`components/projects/posters/posters.ts`). The ones that are apps of their own carry
  `sr-grounds.css` byte for byte: copy it again when it changes here.

### The vocabulary (`src/lib/styles/sr-system.css`, fenced under `.sr-page` / `.sr-portal`)

- **Bands:** `section.band` (+ `.tint`, `.ink`, `.tight`, `.flush`) > `.inner` (+ `.narrow`).
- **Type:** `.kicker .lede .note(.warn|.good) .err .field-label .dim .link .mark`.
- **Controls:** `.cta`, `.btn` (`.sm`, `.danger`; selected via `aria-pressed` / `aria-current` /
  `.picked`), `.chip`, `.seg` (buttons inside, selected via `aria-pressed`), `.text-input`
  (`.area`, `.select`), `.actions`, `.controls`, `nav.jump > .inner > a|button` (`aria-current`
  / `.on`).
- **Layout:** `.grid` (auto-fit 300), `.grid12` with `.span-4|6|8|12`, `.stack(.tight)`,
  `.section-gap`.
- **Cards** (Workbench only): `.card` with tone `.t-urgent|t-action|t-watch|t-good|t-steady|t-quiet`
  (or `.plain`); `.card-head .card-kicker .card-title(.as-text) .card-figure(.sm) .card-body(.sm|.lead|.clamp) .card-meta .card-actions`.
- **Pills and tags:** `.pill` (+ tone), `.tag` (+ tone).
- **Ledger:** `.tbl-wrap > table.tbl(.compact)`; `th/td.right`, `td.num`, `.nowrap`, `.cell-wrap`, `.cell-lead`, `.cell-title`.
- **Empty state:** `.empty > .kicker + p + .cta`.
- **Drill / panel:** `.detail .detail-block .detail-line(.said)`. A panel portalled to
  `<body>` puts `sr-portal` on itself.

Prefer the vocabulary over page-local CSS. Keep page-local CSS for what is genuinely the
page's own (a chart, a map), and write it in tokens.

## Literal → token map (what "all tokens" means)

| Was | Becomes |
| --- | --- |
| `background: var(--text-primary)` used as a BAND / bar / tooltip ground | `var(--chrome-bg)`, with text `var(--chrome-ink)` (stays dark in both themes) |
| `background: var(--text-primary)` used as a SELECTED fill, with `--bg` text | keep it (it inverts correctly) |
| `rgba(26,16,8,.03–.05)` fill | `var(--surface-sunken)` / `var(--bg-section)` |
| `rgba(26,16,8,.06–.08)` | `var(--card-bg)` / `var(--divider)` |
| `rgba(26,16,8,.10)` line | `var(--line-hair)` |
| `rgba(26,16,8,.14)` | `var(--line)` |
| `rgba(26,16,8,.16–.2)` | `var(--line-strong)` |
| `rgba(26,16,8,.18)` border | `var(--card-border)` |
| `rgba(26,16,8,.45)` / `.65` text | `var(--text-ghost)` / `var(--text-muted)` |
| `#1a1008` | `var(--text-primary)` on paper text, `var(--chrome-bg)` as a ground |
| `#ede4d4`, `#f2e8d5`, cream | `var(--bg)` (page) or `var(--chrome-ink)` (text on ink) |
| `rgba(237,228,212,a)` on an INK band | `var(--on-ink-05|08|12|14|16|30|45|55|70|80)` (nearest) |
| `#c4570a` / `#e8863a` | `var(--accent)` / `var(--accent-on-dark)` (on ink) |
| `rgba(196,87,10,a)` | `var(--accent-tint-04|08|14|20|25|35|50)` |
| `#0e5b66` and its alphas | `var(--accent-ink)` / `var(--accent-ink-tint-*)` |
| greens / oranges / reds as status | `--success --warn --error` (+ `-bg`, `-border`), `--good`, `--trend-down` |
| white `#fff` | `var(--bg)` or `var(--chrome-ink)` (there is no white) |
| a category colour | `var(--chart-cat-1..4)`, legend-only |
| a mix you need | `color-mix(in srgb, var(--token) N%, transparent)` |
| `border-radius: 0/2px/4px/8px` | `var(--radius-card)`, `var(--radius-control)` or `var(--radius-field)` by what it is (pills `var(--radius-pill)`) |
| `font-family: 'X'` | the role token |
| `box-shadow` for elevation | `var(--card-shadow, none)` on a card (none as designed), `var(--elev-pop)` on a floating layer, else remove it |

On an ink band never use paper tokens (`--text-muted`, `--line`, `--accent`): use `--on-ink-*`
and `--accent-on-dark`.

## Checking

```sh
node scripts/check-design-system.mjs --files <files…>   # per-file detail; aim for 0
node scripts/check-design-system.mjs                    # ratchet: nothing may go up (counts ch caps too)
node scripts/check-font-sizes.mjs                       # 12px floor
```

Look at it in BOTH themes: the local preview runs night by default; set the `sr_theme=day`
cookie for paper.

## The design studio

`/admin/estate/design-system/studio` changes the design on the real pages. It keeps a draft on the
owner's computer; nothing reaches the site until Publish. The studio itself always wears the
original design, so no draft can make it hard to use.

- Every setting is described once, in `src/lib/design/settings.ts`: its name, its section, its
  range, how to read it from a layer and write it to one. The panels, the search, the inspector,
  the All table, the publish list and the design-token file all come from there. A new setting goes
  there first, and its control carries the setting's `ctl-…` id so search can go to it.
- **Posters** has the colour a page opens in, the paints, and the whole site as a wall of small
  posters. A colour gives a paint family (warm, cool, green) its hue and nothing else: lightness is
  the recipe's (`paints.ts`, held to `sr-grounds.css` by `paints.test.ts`), so no choice can make a
  poster's words hard to read. Unset, warm follows the highlight colour, cool the second colour and
  green the colour for good. `paint-mix.ts` does the browser's sums for the studio's pictures and
  for the check before publishing.
- The colours of a poster wall (`/`, `/projects`, `/news`, the Engine Room) go with their drawings
  and are not settings; the paints repaint them. A canvas keeps the colours it read, so the preview
  says `sr-studio-drawn` on the document when it has changed them.
- Health, Drive, Workflows and jkai take the paints through `/api/design/studio.css`. Their opening
  colour is in their own code.
- Clicking a part of the page reads the rule that wins for each property (`inspect.ts`), finds the
  setting behind its token, and tries it before saying it moves the part. What a page types for
  itself is listed with a note to copy.
- Check pushes each family of settings a long way and counts what did not move (`score.ts`). A page
  scores by using the tokens above; "By hand" is the count from `check-design-system.mjs`.
- A saved version is not on the site. "Try on the site" sets a cookie that the root layout reads for
  the owner only; a visitor holding the same cookie gets the published design.
- Export gives a studio file, design tokens (`$type`/`$value` JSON) or CSS. Import takes the first
  two, checks every value, and puts them in the draft.
- The parts are in `src/lib/components/admin/studio/`: `studio.svelte.ts` (what they share),
  `draft.svelte.ts` (undo and the kept copy), `Stage` and `StudioFrame` (the preview), and a file
  for each panel. The preview never shows `/login` or the studio.
