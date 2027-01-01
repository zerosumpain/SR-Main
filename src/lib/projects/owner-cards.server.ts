// Cards for pages that exist on /projects but must never be advertised.
//
// SERVER ONLY, and the filename says so: `*.server.ts` makes a client import a
// build error. That is the point. `./cards.ts` is imported by `+page.svelte`,
// so every key, title and blurb in it ships to anonymous visitors inside a JS
// chunk whether or not the card renders — which for these pages would publish
// the one fact they are hiding. These never leave the server unless the viewer
// is the owner.
//
// Why not just add them to PROJECT_CARDS and toggle them private?
// `registry-cards.test.ts` forces every carded key into STATIC_PROJECT_KEYS,
// and that list is the set whose default is PUBLIC (see $lib/projects/
// visibility). A card there is public on first deploy until somebody remembers
// to write a `project_visibility` row by hand — a default that fails open, on a
// page rendering five people's movements. An owner-only card carries no
// visibility key at all, so there is nothing to forget and no toggle to misclick.

import type { ProjectCard } from '$lib/projects/cards';

// The Local Plan Navigator left this list on 2026-10-07, and Wildmind on
// 2026-10-17, for PROJECT_CARDS as private-by-default cards (PRIVATE_BY_DEFAULT
// in $lib/projects/visibility), so the owner can hand them out with a /projects
// share link.
//
// Spend (2026-12-19) is the opposite case: a bank statement has no audience,
// so it has no share link to hand out and belongs here for good. The page is
// its own app (zerosumpain/SR-Spend, behind a gateway), which refuses anyone
// but the owner itself; Main keeps this card and the bank reading
// (/api/internal/spend).
//
// Flipper (2026-12-21) is a workbench for one person's own device. It is also
// its own app (zerosumpain/SR-Flipper) and refuses anyone but the owner; Main
// keeps only this card.
//
// Scribe Bridge (2026-12-26) carries one person's own notes between OneNote and
// a Kindle. Also its own app, which refuses anyone but the owner itself.
//
// Mentor (2026-12-31) is as private as Spend, and has a lock of its own behind
// the sign-in. This repository is public, so the card says only that it is there.
export const OWNER_ONLY_CARDS: ProjectCard[] = [
  {
    key: 'spend',
    href: '/projects/spend',
    label: 'Open Spend',
    kind: 'Tool',
    tag: 'Private · Live bank data',
    title: 'Spend — Household Money',
    blurb:
      'The household’s money in one place. Every payment from the bank, cards and PayPal, once, and what it means from here: whether the account lasts to payday, the year ahead, ways to save and what each is worth, better deals, the quickest way out of debt, what is owned and owed, investing and pensions. JKai says so when something needs doing.',
    chips: 'Forecast · savings · debts · pensions · owner only · independent app',
    ownerOnly: true,
    separateApp: true,
  },
  {
    key: 'flipper',
    href: '/projects/flipper',
    label: 'Open Flipper',
    kind: 'Tool',
    tag: 'Private · Talks to the device over USB',
    title: 'Flipper — Workbench',
    blurb:
      'A workbench for the Flipper Zero. It connects when the device is plugged in, installs firmware and apps, moves files, backs up settings, and shows the screen live. It also keeps version numbers beside the latest and lists new releases from the repositories worth watching.',
    chips: 'WebSerial · firmware · app catalogue · owner only · independent app',
    ownerOnly: true,
    separateApp: true,
  },
  {
    key: 'scribe-bridge',
    href: '/projects/scribe-bridge',
    label: 'Open Scribe Bridge',
    kind: 'Tool',
    tag: 'Private · OneNote and the Kindle Scribe',
    title: 'Scribe Bridge — OneNote on the Kindle, and Back',
    blurb:
      'Sends the OneNote pages I choose to my Kindle Scribe at set times, and puts what I write on them back on the page they came from. Every sheet carries a code, so it finds its way home even if the Kindle renames the file. It writes in one marked box and leaves the rest of the note alone.',
    chips: 'OneNote · Send to Kindle · handwriting · owner only · independent app',
    ownerOnly: true,
    separateApp: true,
  },
  {
    key: 'mentor',
    href: '/projects/mentor',
    label: 'Open Mentor',
    kind: 'Tool',
    tag: 'Private · Locked with a passphrase',
    title: 'Mentor — Think It Through Out Loud',
    blurb: 'Sit down and talk, and it listens. What is said stays in it, locked, and nothing else on the site can read it.',
    chips: 'voice · owner only · independent app',
    ownerOnly: true,
    separateApp: true,
  },
];
