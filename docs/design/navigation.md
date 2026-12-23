# Navigation — one bar, every page

Adopted 2026-09-03 (PR #665). Binding on new pages.

Before this, the site had **six** navigation dialects and **111 pages with no top
nav at all**. Where you were, how you got up a level, and whether there was a way
home all depended on which family you had landed in. The principle is simply that
a reader should never have to learn this page's particular answer.

## The bar

```
[house] [≡ Room] [← parent] [NAME] [ its pages … ] ········ [WildMind] [tools] [cog] [jkai]
```

One component draws it: `SiteHeader.svelte`. Every page wears it, and so does
every project. The order does not vary:

- **House** is always first, always `/`.
- **Room** opens the site's one menu.
- **Back** is one level up. When the page above is a cell of the strip, that
  cell carries the arrow instead, so two neighbours never lead to one place.
- **Name** is the section's, or a project's own. It is left out where the strip
  already says it.
- **Its pages** are the section's items, or its room-mates. The one you are on
  is a solid block in the colour its page opens in.
- **WildMind** is open to everyone. A project's bar, and a narrow one, leave it
  to the foot of the menu.
- **Tools** are the page's own controls: day or night, a live figure, an action.
- **The cog** is the owner's way into the design studio.
- **jkai** is the orange block in the corner, and holds nothing. A signed-out
  visitor to the front page finds Sign in there.

## Rooms

Added 2026-11-10. Every destination on the site is filed in one of five rooms,
`ROOMS` in the manifest:

| Room | Holds |
|---|---|
| Show | Projects, Writing, Now, Editor |
| Life | Health, House, Trips, Wish list |
| Know | News, Daydreams, Research, Intel, Notes |
| Make | Canvas, Develop, Codegraph, Prompts, Drive |
| Run  | Admin, Sources, Activity, Shipped |

A room is not a page and has no URL. The room cell (`RoomMenu.svelte`) is a
button naming the room you are in, and it opens the map below: the one menu,
with every room side by side and yours marked. Anywhere is one hover and one
click from anywhere. There are no per-room dropdowns: until 2026-11-23 each room
had its own list and `/` wore five separate room cells; John preferred the
single block the home icon opened, so every way in now opens that. Three
consequences:

- **A page with no sub-nav of its own shows its room-mates** (Trips shows
  Health, House, Trips, Wish list), not the whole site.
- **A page in no room** (`/`, jkai chat) wears the same single cell, labelled
  NAVIGATION.
- **A viewer who reaches fewer than seven destinations wears no rooms** (`ROOMS_FROM`). A
  signed-out visitor gets Projects, Writing, Health as a flat strip.

Adding a destination means adding one row to one room. A page's room is worked
out from those rows (`roomFor`), so a section never declares it. Do not hang a
destination under the jkai cell again: that drawer is what rooms replaced.

## The map, and go-or-ask

Added 2026-11-10; the site's only menu since 2026-11-23. Wherever the room
cell is worn, the whole site is one sheet away (`NavMap.svelte`, drawn beside
the room cell):

- **Three ways in.** Rest a mouse on the home icon or the room cell, press the
  room cell (touch, keyboard), or press `/` anywhere outside a field. The home
  icon is still a link home: hovering shows the map, clicking goes.
- **Empty, it is the map**: the five rooms as five poster tiles, each on its own
  colour (`ground` in the manifest), side by side or two abreast on a phone, the
  room you are in marked, the current place cut out, every row with
  its one-line description, and above them **Lately** — the last few places
  this browser visited (`localStorage`, never sent anywhere).
- **Typed in, it is go-or-ask.** Every word typed must begin a word of a
  place's label, its room or section, or its address (`placesFor` and
  `matchPlaces` in `src/lib/nav/go.ts`). Enter goes to the first match. For
  the owner the last row hands the line to jkai as a question (`askHref`), so
  a line that names no place is asked.
- **A place is a nav row.** The box indexes the manifest (rooms, the jkai
  cell, each section's sub-nav) and nothing else, so it can never reach what
  the bar itself would not show that viewer. A route with no nav row is not a
  place; give it a row and it is found.

A viewer who wears no rooms has no map: three destinations need no index.

## Adding a page

1. **Put it in the manifest.** `src/lib/nav/site-nav.ts` is the only thing that
   decides where "up" is. Usually a new page inherits the section it sits under
   and needs no entry at all. **Never hand-write a back link.**
2. **Render the bar.** Nearly always the family's shell already does it:
   `PageFrame`, `PageHeader`, `HubHeader`, `AdminTopNav`, all of them `SiteHeader`
   underneath. A standalone page mounts `SiteHeader` as the *first* element of its markup — a
   sibling above the page wrapper, never inside a scroll container.
3. **Read the path safely.** `currentPath()` / `currentIsOwner()` from
   `$lib/nav/page-path`. Never `page.url` from `$app/state`: it throws outside a
   request and takes every component test with it.

## What the tests enforce

`tests/lib/nav/` fails the gate on any of these:

- A page that neither wears the bar nor appears in `CHROME_EXCLUSIONS`.
- An entry in `CHROME_EXCLUSIONS` is required to carry a **written reason**.
  "It looked cluttered" is not one. "It is a `position: fixed; inset: 0`
  full-viewport stage that covers anything sticky" is.
- A back link that resolves to a route which does not exist, or to a page that is
  itself chrome-less — a destination with no way out is a trap, not a parent.
- More or fewer than exactly one lit sub-nav cell.

## Do not

- **Hand-roll a `← Back` link** in a page or masthead. The bar owns that
  affordance. A second one is the inconsistency this removes — eight pages had
  two before the unification.
- **Publish a `pageMenu.back` that skips levels.** Intel and Codegraph both did
  (`back: chat`), which made them the only two surfaces where back jumped
  straight to the top. Removed 2026-09-03.
- **Offer a signed-out visitor an owner-only destination.** Flag it `ownerOnly`.
  An owner-only *section* hides its whole item list, not just flagged items.
- **Derive nav from the route tree or `.github/public-routes.txt`.** `/projects`
  is a public PREFIX, so that resurrects `/projects/landgrab` and
  `/projects/family-life360-history` — owner-only surfaces, gated only inside
  their own loads, deliberately absent from every index.
- **Assume a height.** The bar is 40px, or 44px on a narrow or touch screen, and
  a project's second row adds 36px or 40px below 1100px. `SiteHeader` alone sets
  these. Do arithmetic on `var(--site-nav-height)`; for a row of your own under
  the bar use `var(--bar-2)`.
- **Draw a second bar** for a project, or restyle this one from outside. What a
  project needs goes in through the props below.

## A project's bar

A project is a place of its own, so its name and its own pages take the middle.
The way home, the way up, the menu and jkai stay where they are everywhere else.

```svelte
<SiteHeader own={{ label: 'The Engine Room', href: '/projects/engine-room' }} {items} ground="orange" {isOwner} {reach}>
  {#snippet mark()}<svg …/>{/snippet}
  {#snippet right()}<button class="nav-tool">Ask it</button>{/snippet}
</SiteHeader>
```

- Places go in `items`. Controls go in `right`, as `nav-tool` (and `solid` for
  the one that matters most, `aria-pressed` for a switch).
- Below 1100px the pages take a second row, so they are read and not scrolled
  for. On a phone the controls join them there and the name keeps the first row.
- **Pass `isOwner` and `reach`.** `isOwner` defaults to true, so a project that
  forgets offers owner-only places to the public.
- An app in its own repository keeps byte copies of these files. The list, and
  the hashes that guard it, is `shared-with-extracted.json`. The app brings its own
  `$lib/design/page-ground`: a `pageGround()` without the studio.
- A project with no Svelte in it draws `static-bar.css`'s markup in its own
  source. A bundle nobody maintains gets it from the bundle route: give it a
  `bar` in `BUNDLE_PROFILES`. A full-screen game keeps its screen, and has the
  way home in its menu.

## How it looks

The bar is drawn like the posters under it: heavy Inter, flat colour, no
hairlines, no small capitals.

- **Its ground is ink in both themes** (`--chrome-bg`, `--chrome-ink`). Never
  read a paper token inside it: `--accent` scores 2.6:1 on it, and
  `--accent-on-dark` is the one to use.
- **Colour means "you are here"**, and the block runs into the page's cover
  below. The page's colour comes from `pageGround()`, so the
  design studio's choice counts here too; pass `ground` where
  a page opens in another. Pages on ink, cream or sky get a cream block.
- **Orange in the corner is jkai**, and the open menu's own cell.
- **It is dense.** Labels are `--fs-nav`, cells 10px apart at the sides, and the
  menu shows every place at once on a laptop. Every target is its row's full
  height: 40px for a mouse, 44px for a finger (40px in a second row).
