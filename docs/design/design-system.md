# The design system — how to move a page onto it

The /health grammar, applied sitewide. Spec and decision log: Drive
`Architecture/2026-12-12-sitewide-design-system-from-health-r2.md`. Specimen: `/design`
(owner only) renders every part in both themes.

## The decisions (do not re-litigate)

| No. | Rule |
| --- | --- |
| D1 | Every page is a **Report** (`CoverBand` → lettered `SectionHead`s → bands) or a **Workbench** (`TitleBand` → optional jump row → cards). |
| D2 | Lettered kickers (`A / PEOPLE`) on Reports only. A Workbench uses plain kickers. |
| D3 | Radius 0 everywhere. Pills (read-only tags) are 100px. Dots may be 50%. |
| D4 | A selected state is an **ink** fill (`--text-primary` ground, `--bg` text). Accent means now / live / primary signal, never "selected". |
| D5 | One filled ink button per view (`.cta`) for the committing action; everything else is a ghost (`.btn`). Accent is never a button fill. |
| D6 | Reports have no cards (bands and hairlines). Workbenches use the one `.card`. |
| D7 | **Night by default**, one toggle in the site bar. A page takes the theme once its insides are all tokens. |
| D8 | A dialect may restyle content, never chrome. Kept: field-study serif, the blog post body (notes-paper), jkai's Selawik body, game boards, and the /projects views (sentence / place / notes, the landing page's own, chosen by the `sr_hero_view` cookie). Their ink covers use `--chrome-bg`/`--chrome-ink` so they stay ink at night. Folded: Engine Room's `--er-*`, Trips (now a Workbench). |
| D9 | Pages name font ROLES (`var(--font-display|body|mono|code|brand|read)`), never a face. |
| D10 | The landing page (`/`) is deferred: leave it alone. |
| D11 | **Text fills its column** (John, 2026-12-12: "responsive, full width text"). No `ch`/`rem` cap on prose, ledes, straps or notes. To shorten a line, narrow the COLUMN it sits in (a grid cell, a two-column head), never the text. Page wrappers use `--page-max`, forms included (capture, trips, wish list): a page is never one narrow column in the middle of the screen. Admin `PageWrap`'s `standard`/`wide` both resolve to `--page-max`. A Full-width blog post with no sidenotes or floated figures closes its empty note column. Caps stay only on layout, dialogs and the sign-in box: a truncated table cell, an input, a tooltip, a label inside a drawing. The blog post's reader control keeps Narrow / Medium as a choice; Full is the default. |

## The parts

- `$lib/components/sr/PageFrame.svelte`: `type="report|workbench"`, `path`, `themed` (default
  true), `navBack`, `footer`, `note`, `footerAction`. The site bar, grain, ink footer and the
  theme. Use this instead of `HealthShell` / `PageHeader` for a page.
- `SrScope.svelte`: just the `.sr-page` fence and the theme, for a section's own shell
  (AdminShell).
- `CoverBand.svelte` (Report opener): `kicker`, `title: string[]`, `strap`, `live`, `deck: StatTile[]`.
- `TitleBand.svelte` (Workbench opener): `kicker`, `title: string[]`, `strap`, `summary: StatTile[]` (≤4), `aside` snippet.
- `SectionHead.svelte`: `kicker`, `title: string[]` (one entry per line), `strap`, `dark`, `level`, `id`, `aside`. Title and strap are two equal columns, and the strap fills its own (`strapCh` is ignored since D11).
- `StatDeck.svelte`: `tiles: { label, value, unit?, sub?, tone?: 'good'|'down'|'lit', href? }[]`, `dark`, `min`.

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
| `border-radius: 2px/4px/8px` | `0` (pills `var(--radius-pill)`) |
| `font-family: 'X'` | the role token |
| `box-shadow` for elevation | remove it, or `var(--elev-pop)` on a floating layer only |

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
