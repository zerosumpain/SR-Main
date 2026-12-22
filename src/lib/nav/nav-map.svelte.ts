// Shared state for the site map (`NavMap.svelte`): the sheet under the home
// icon that lists every room and holds the go-or-ask box.
//
// The sheet is the site's one menu. It is drawn once per page, by whichever
// `RoomMenu` mounted first. The triggers are elsewhere: the home icon and the
// room cell on each bar open it on hover, the room cell on a press (a touch
// screen, a keyboard), and `/` from anywhere outside a field.
import { browser } from '$app/environment';
import { LATELY_KEPT, latelyWith } from './go';

export const navMap = $state({
  open: false,
  /** Opened by resting on the home icon: it leaves when the pointer does. */
  hovered: false,
  /** The `RoomMenu` drawing the sheet. Null where no bar wears rooms: no map. */
  host: null as string | null,
});

let timer: ReturnType<typeof setTimeout> | undefined;
/** What opened the sheet from the keyboard, so Escape can hand focus back. */
let opener: HTMLElement | undefined;

export function openNavMap(from?: HTMLElement): void {
  clearTimeout(timer);
  opener = from;
  navMap.hovered = false;
  navMap.open = true;
}

/** Escape: close, and put focus back on the cell that opened it. */
export function dismissNavMap(): void {
  const back = opener;
  closeNavMap();
  back?.focus();
}

export function closeNavMap(): void {
  clearTimeout(timer);
  opener = undefined;
  navMap.open = false;
  navMap.hovered = false;
}

/** Typing, or pressing inside it: the sheet stays until it is dismissed. */
export function pinNavMap(): void {
  clearTimeout(timer);
  navMap.hovered = false;
}

/**
 * For the home icon's `onpointerenter`. A pause first: the icon sits in the
 * corner every pointer passes on its way somewhere else.
 */
export function homeHoverOpen(e: PointerEvent): void {
  hoverOpen(e, 320);
}

/**
 * For the room cell's `onpointerenter`. Barely a pause: the cell says it opens
 * something (it carries a caret), so arriving on it is the request.
 */
export function cellHoverOpen(e: PointerEvent): void {
  hoverOpen(e, 90);
}

function hoverOpen(e: PointerEvent, wait: number): void {
  if (e.pointerType !== 'mouse' || !navMap.host) return;
  clearTimeout(timer);
  if (navMap.open) return;
  timer = setTimeout(() => {
    opener = undefined;
    navMap.hovered = true;
    navMap.open = true;
  }, wait);
}

/** For `onpointerleave`, on the home icon and on the sheet. */
export function mapHoverLeave(e: PointerEvent): void {
  if (e.pointerType !== 'mouse') return;
  clearTimeout(timer);
  if (navMap.open && navMap.hovered) timer = setTimeout(closeNavMap, 220);
}

/** The pointer reached the sheet from the icon: keep it. */
export function mapHoverStay(e: PointerEvent): void {
  if (e.pointerType === 'mouse') clearTimeout(timer);
}

// "Lately" is this browser's, and only a convenience: every read and write can
// fail (private window, blocked storage), and the map draws without it.
const LATELY_KEY = 'sr-nav-lately';

export function readLately(): string[] {
  if (!browser) return [];
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(LATELY_KEY) ?? '[]');
    return Array.isArray(kept) ? kept.filter((h) => typeof h === 'string').slice(0, LATELY_KEPT) : [];
  } catch {
    return [];
  }
}

export function recordVisit(href: string): void {
  if (!browser || window.top !== window.self) return; // a studio preview is not a visit
  try {
    localStorage.setItem(LATELY_KEY, JSON.stringify(latelyWith(readLately(), href)));
  } catch {
    /* not remembered; nothing depends on it */
  }
}

// "Most used" is the owner's, kept on the server so the phone and the desk
// agree. Served by SR-Main at one address whichever app drew the bar. Like
// Lately it is a convenience: when it fails the map draws without it.
const USAGE_API = '/api/nav/usage';
export type UsedPlace = { label: string; href: string; context: string; external: boolean };
export const mostUsed = $state({ places: [] as UsedPlace[], all: [] as UsedPlace[] });
let askedAt = 0;

/** Read the ranking, at most once a minute. */
export async function loadMostUsed(): Promise<void> {
  if (!browser || Date.now() - askedAt < 60_000) return;
  askedAt = Date.now();
  try {
    const res = await fetch(USAGE_API, { headers: { accept: 'application/json' } });
    if (!res.ok) return;
    const body = (await res.json()) as { top?: UsedPlace[]; places?: UsedPlace[] };
    if (Array.isArray(body.top)) mostUsed.places = body.top;
    if (Array.isArray(body.places)) mostUsed.all = body.places;
  } catch {
    /* no ranking today */
  }
}

// What each place has to say for itself today, for the owner: "2 waiting for
// you" beside Daydreams. Counts only, never a title. A place it does not name
// keeps its fixed line, and so does every place when the read fails.
const PULSE_API = '/api/nav/pulse';
export type PulseLine = { text: string; needsYou: boolean };
export const navPulse = $state({ places: {} as Record<string, PulseLine> });
let pulseAt = 0;

/** Read the live lines, at most twice a minute. */
export async function loadPulse(): Promise<void> {
  if (!browser || Date.now() - pulseAt < 30_000) return;
  pulseAt = Date.now();
  try {
    const res = await fetch(PULSE_API, { headers: { accept: 'application/json' } });
    const body = res.ok ? ((await res.json()) as { places?: Record<string, PulseLine> }) : null;
    navPulse.places = body?.places ?? {};
  } catch {
    navPulse.places = {};
  }
}

let counted = '';

/**
 * Count an owner's visit. `keepalive`, because the page is usually leaving.
 * Moving about inside one place is one visit: the first two parts of the
 * address name the place, and the server files deeper pages under it. Admin
 * is many places under one address, so there the whole path is the place.
 */
export function countVisit(href: string): void {
  const path = href.split(/[?#]/)[0];
  const place = path.startsWith('/admin/') ? path : path.split('/').slice(0, 3).join('/');
  if (!browser || window.top !== window.self || place === counted) return;
  counted = place;
  void fetch(USAGE_API, {
    method: 'POST',
    keepalive: true,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ href }),
  }).catch(() => {});
}
