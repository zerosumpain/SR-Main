// src/lib/jkai-head/client.ts
//
// jkai's head: always in the corner of every page, and it opens into a bubble:
// what he has to say, a question or a reply to him without leaving the page, and
// the way back to a chat. On the front page he is out for a walk
// (`JkaiBody`) and runs back to it when there is something to say. Plain DOM in a shadow
// root, because it runs in applications that share nothing else: it takes their
// colours where they have the site's tokens and its own where they do not.
//
// `runHead` is serialised with `toString()` (as `$lib/analytics/project-tracker`
// is), so it may reference nothing outside itself. Styles go in as a
// constructed sheet, which a page's Content-Security-Policy does not refuse.

import { FACE_CSS, FACE_SVG, type Mood } from './face';
import type { ChatSays, HeadSays, RecentChat } from './head';
import type { Rich } from './rich';

export interface HeadConfig {
  face: string;
  css: string;
}

/** The rest of him, where a page has it ($lib/components/landing/Errand.svelte), at `window.__srJkaiBody`. */
export interface JkaiBody {
  /** Run to the bubble, wherever it is now, and say when his head is behind it. */
  come(at: () => DOMRect, there: () => void): void;
  /** Off he goes again. */
  go(at: () => DOMRect): void;
}

export function runHead(CFG: HeadConfig): void {
  const w = window as unknown as Record<string, unknown>;
  if (w.__srJkaiHead || window.top !== window) return;
  w.__srJkaiHead = true;

  const POLL_MS = 60_000;
  const SEEN = 'sr-jkai-head-seen';
  const MONTH = 30 * 86_400_000;
  // Where he already has jkai in front of him, or a screen nobody should float over.
  const AWAY = /^\/(jkai|login|tv|cast|welcome|oauth)(\/|$)/;

  type Say = HeadSays;
  let says: Say[] = [];
  let at = 0;
  let open = false;
  /** He is on a new chat and not on something jkai said. */
  let fresh = false;
  let recent: RecentChat[] = [];
  let path = location.pathname;

  // ── When he was last at the chat, in this browser ──
  // An answer is news only if he asked here and had left before it came. `from`
  // is when he sat down: a reload does not count as leaving.
  const CHAT = 'sr-jkai-head-chat';
  const AT_CHAT = /^\/jkai\/?$/;
  function visit(): { from: number; to: number } | null {
    try {
      const v = JSON.parse(localStorage.getItem(CHAT) || 'null') as { from?: number; to?: number } | null;
      return v && typeof v.from === 'number' && typeof v.to === 'number' ? { from: v.from, to: v.to } : null;
    } catch {
      return null;
    }
  }
  function stamp() {
    if (!AT_CHAT.test(location.pathname) || document.visibilityState !== 'visible') return;
    const was = visit();
    const now = Date.now();
    try {
      localStorage.setItem(CHAT, JSON.stringify({ from: was && now - was.to < 60_000 ? was.from : now, to: now }));
    } catch {
      /* private mode: no answers brought to him */
    }
  }
  // What he asked from the bubble, whatever page he was on.
  const MINE = 'sr-jkai-head-mine';
  const jobOf = (id: string) => id.replace(/^chat:(now:)?/, '');
  function mineToo(add?: string): Record<string, number> {
    let all: Record<string, number> = {};
    try {
      all = Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem(MINE) || '{}') as Record<string, number>).filter(([, till]) => till > Date.now()));
      if (add) localStorage.setItem(MINE, JSON.stringify({ ...all, [add]: Date.now() + 6 * 3_600_000 }));
    } catch {
      /* private mode */
    }
    return add ? { ...all, [add]: 1 } : all;
  }
  /** Just asked, and perhaps not in the feed yet. */
  let sent: { say: Say; till: number } | null = null;
  function brought(chat: ChatSays[], serverNow: string): Say[] {
    const asked = mineToo();
    const his = chat.filter((c) => asked[jobOf(c.id)]);
    if (sent && (Date.now() > sent.till || his.some((c) => jobOf(c.id) === jobOf(sent!.say.id)))) sent = null;
    return [...(sent ? [sent.say] : []), ...his, ...left(chat.filter((c) => !asked[jobOf(c.id)]), serverNow)];
  }
  function left(chat: ChatSays[], serverNow: string): Say[] {
    const v = visit();
    if (!v) return [];
    const ahead = Date.parse(serverNow) - Date.now();
    const mine = (iso: string) => Date.parse(iso) - ahead;
    return chat.filter((c) => mine(c.started) >= v.from - 5_000 && mine(c.started) <= v.to + 5_000 && (!c.ended || mine(c.ended) > v.to));
  }

  // ── What he has put away, for every app on this address ──
  function seen(): Record<string, number> {
    try {
      const all = JSON.parse(localStorage.getItem(SEEN) || '{}') as Record<string, number>;
      return Object.fromEntries(Object.entries(all).filter(([, until]) => until > Date.now()));
    } catch {
      return {};
    }
  }
  /** A question comes back in a few hours if it is still open; the rest is done with. */
  function putAway({ id, kind }: Say) {
    const until = Date.now() + (kind === 'ask' ? 4 * 3_600_000 : MONTH);
    try {
      localStorage.setItem(SEEN, JSON.stringify({ ...seen(), [id]: until }));
    } catch {
      /* private mode: gone for this page only */
    }
    says = says.filter((s) => s.id !== id);
    at = 0;
  }

  // ── The parts ──
  const host = document.createElement('div');
  host.id = 'sr-jkai-head';
  const root = host.attachShadow({ mode: 'open' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(CFG.css);
  root.adoptedStyleSheets = [sheet];
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, words = ''): HTMLElementTagNameMap[K] => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (words) e.textContent = words;
    return e;
  };
  const wrap = el('div', 'wrap');
  wrap.hidden = true;
  const card = el('section', 'card');
  card.id = 'card';
  card.hidden = true;
  card.setAttribute('aria-label', 'jkai');
  const icon = (d: string) => `<svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true" focusable="false"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  const tool = (label: string, d: string) => {
    const b = el('button', 'tool');
    b.type = 'button';
    b.setAttribute('aria-label', label);
    b.title = label;
    b.innerHTML = icon(d);
    return b;
  };
  const top = el('header', 'top');
  const kicker = el('p', 'kicker');
  const prev = tool('The one before', 'M12 5 7 10l5 5');
  const place = el('span', 'place');
  const next = tool('The next one', 'M8 5l5 5-5 5');
  const anew = tool('New chat', 'M10 4v12M4 10h12');
  const shut = tool('Close', 'M5 5l10 10M15 5 5 15');
  top.append(kicker, prev, place, next, anew, shut);
  const body = el('div', 'body');
  body.tabIndex = 0;
  body.setAttribute('role', 'region');
  body.setAttribute('aria-label', 'What jkai says');
  const foot = el('div', 'foot');
  const go = el('a', 'small');
  const later = el('button', 'small');
  later.type = 'button';
  foot.append(go, later);
  const form = el('form', 'ask');
  const box = el('textarea', 'box');
  box.rows = 1;
  box.maxLength = 8000;
  const send = el('button', 'send');
  send.setAttribute('aria-label', 'Send');
  send.innerHTML = icon('M10 16V4M5 9l5-5 5 5');
  const trouble = el('p', 'trouble');
  trouble.setAttribute('role', 'alert');
  form.append(box, send);
  card.append(top, body, foot, trouble, form);
  const head = el('button', 'face');
  head.setAttribute('aria-controls', 'card');
  const hole = el('span', 'hole');
  hole.innerHTML = CFG.face;
  // What is in the ring while he is out: a chat with nobody in it yet.
  const gone = el('span', 'gone');
  gone.append(el('i', ''), el('i', ''), el('i', ''));
  hole.append(gone);
  head.append(hole);
  const count = el('span', 'count');
  const party = el('span', 'party');
  for (let n = 0; n < 12; n++) party.append(el('i', ''));
  const puff = el('span', 'puff');
  puff.append(el('i', ''), el('i', ''), el('i', ''));
  head.append(party, count, puff);
  // Said once to a screen reader when he starts to hold for an answer.
  const live = el('span', 'live');
  live.setAttribute('role', 'status');
  wrap.append(card, head, live);
  root.append(wrap);

  // ── His words, built and never parsed ──
  const TAG: Record<string, keyof HTMLElementTagNameMap> = { p: 'p', h: 'h3', b: 'strong', i: 'em', s: 's', a: 'a', code: 'code', pre: 'pre', ul: 'ul', ol: 'ol', li: 'li', quote: 'blockquote', hr: 'hr', br: 'br', table: 'table', tr: 'tr', th: 'th', td: 'td' };
  function put(into: Node, kids: Rich[]) {
    for (const k of kids) {
      if (typeof k === 'string') {
        into.appendChild(document.createTextNode(k));
        continue;
      }
      const [tag, inner, href] = k;
      if (!TAG[tag]) {
        put(into, inner);
        continue;
      }
      const e = document.createElement(TAG[tag]);
      if (tag === 'a' && href) {
        (e as HTMLAnchorElement).href = href;
        if (!/^\//.test(href)) {
          (e as HTMLAnchorElement).target = '_blank';
          (e as HTMLAnchorElement).rel = 'noopener noreferrer';
        }
      }
      put(e, inner);
      if (tag === 'table') {
        // It scrolls by itself, so the words round it stay put.
        const wide = el('div', 'wide');
        wide.tabIndex = 0;
        wide.append(e);
        into.appendChild(wide);
      } else into.appendChild(e);
    }
  }

  const KICKER = { ask: 'jkai is asking', told: 'jkai found something', dream: 'jkai is daydreaming' };
  const HINT = { ask: 'jkai has a question for you', told: 'jkai has something to tell you', dream: 'jkai is daydreaming' };

  // ── What his face is doing ──
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  const chance = (from: number, to: number) => from + Math.random() * (to - from);
  /** A short turn (a cheer, a wink) worn over the mood until it is over. */
  let turn: { mood: Mood; till: number } | null = null;
  let turnTimer = 0;
  const HELD_LONG = 2 * 3_600_000;
  function moodOf(s: Say | undefined): Mood {
    if (!s) return 'resting';
    if (s.upset) return 'worried';
    if (s.kind === 'told') return 'telling';
    if (s.kind === 'dream') return s.asked ? 'thinking' : 'dreaming';
    // Left holding for hours, he starts to look it.
    return s.at && Date.now() - Date.parse(s.at) > HELD_LONG ? 'worried' : 'asking';
  }
  const KEEP = new Set(['wrap', 'out', 'pop', 'upset', 'deep', 'up']);
  function wear(mood: Mood) {
    const now = turn && turn.till > Date.now() ? turn.mood : mood;
    if (wrap.dataset.mood === now) return;
    wrap.dataset.mood = now;
    for (const c of [...wrap.classList]) if (!KEEP.has(c)) wrap.classList.remove(c);
    wrap.classList.add(now);
    glance(now === 'thinking' ? 2.2 : 0, now === 'thinking' ? -2.4 : 0);
    tell({ mood: now });
  }
  function perform(mood: Mood, ms: number, then?: () => void) {
    if (still.matches) {
      then?.();
      return;
    }
    turn = { mood, till: Date.now() + ms };
    clearTimeout(turnTimer);
    wear(mood);
    turnTimer = window.setTimeout(() => {
      turn = null;
      then?.();
      draw();
    }, ms);
  }
  /** Where the eyes are, in the picture's own units: 3 across is as far as they go. */
  function glance(x: number, y: number) {
    head.style.setProperty('--lx', x.toFixed(2));
    head.style.setProperty('--ly', y.toFixed(2));
  }
  const awake = () => !still.matches && !wrap.hidden && !['dreaming', 'celebrating', 'winking'].includes(wrap.dataset.mood ?? '');
  function blink(again = Math.random() < 0.2) {
    if (awake()) {
      wrap.classList.add('blink');
      setTimeout(() => wrap.classList.remove('blink'), 130);
    }
    window.setTimeout(() => blink(again ? false : undefined), again ? 260 : chance(2200, 6000));
  }
  function wander() {
    if (awake()) {
      const thinking = wrap.dataset.mood === 'thinking';
      glance(thinking ? chance(-2.6, 2.6) : chance(-2.4, 2.4), thinking ? chance(-2.8, -1.6) : chance(-1, 1));
      if (!thinking) window.setTimeout(() => awake() && glance(0, 0), chance(700, 1500));
    }
    window.setTimeout(wander, chance(5000, 11_000));
  }
  // Near him, his eyes are on the pointer.
  let near = false;
  document.addEventListener(
    'pointermove',
    (e) => {
      if (!awake() || e.pointerType === 'touch') return;
      const r = head.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height / 2);
      const far = Math.hypot(dx, dy);
      if (far < 260) {
        glance((dx / Math.max(far, 40)) * 2.6, (dy / Math.max(far, 40)) * 2.2);
        tell({ look: [dx / Math.max(far, 40), -dy / Math.max(far, 40)] });
      } else if (near) {
        glance(0, 0);
        tell({ look: [0, 0] });
      }
      near = far < 260;
    },
    { passive: true },
  );
  // ── The same head in 3D ──
  // Drawn by the JKai in 3D app's own script (SR-JKai-3D src/corner), on a thread of
  // its own, once the page has settled. The drawn face is there first and stays
  // unless the other has shown itself: an old browser, a small or slow machine,
  // saved data, less movement asked for, or that app being down all end there.
  const FLAT = 'sr-jkai-head-flat';
  /** `always` draws him however slow it is, `never` not at all; otherwise when it may be tried again. */
  const flat = () => {
    try {
      return localStorage.getItem(FLAT) ?? '';
    } catch {
      return '';
    }
  };
  let deep: Worker | null = null;
  let deepAsked = false;
  let deepRuns = false;
  const tell = (what: object, moved: Transferable[] = []) => deep?.postMessage(what, moved);
  function flatten(forNow = false) {
    deep?.terminate();
    deep = null;
    wrap.classList.remove('deep');
    hole.querySelector('canvas')?.remove();
    if (forNow) return;
    try {
      // Too much for this machine: not again for a week.
      localStorage.setItem(FLAT, String(Date.now() + 7 * 86_400_000));
    } catch {
      /* asked again next time */
    }
  }
  function deepen() {
    const how = flat();
    const nav = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
    const small = (nav.hardwareConcurrency || 8) < 4 || (nav.deviceMemory ?? 8) < 4 || nav.connection?.saveData;
    if (deepAsked || still.matches || how === 'never' || Number(how) > Date.now() || (how !== 'always' && small)) return;
    if (!('transferControlToOffscreen' in HTMLCanvasElement.prototype)) return;
    deepAsked = true;
    let waited = false;
    const begin = async (): Promise<void> => {
      // On the front page the rest of him may be a moment behind, and then he is out.
      if (location.pathname === '/' && !w.__srJkaiBody && !waited) {
        waited = true;
        window.setTimeout(() => void begin(), 8000);
        return;
      }
      // Out on the front page, or away, by now: asked again when he is back in the ring.
      if (wrap.hidden || out) {
        deepAsked = false;
        return;
      }
      const at = await read<{ v: number; src: string }>('/projects/jkai-3d/corner');
      if (at.body?.v !== 1 || !at.body.src.startsWith('/projects/jkai-3d/') || !host.isConnected) return;
      const canvas = el('canvas', '');
      canvas.setAttribute('aria-hidden', 'true');
      hole.append(canvas);
      try {
        deep = new Worker(at.body.src);
        deep.onerror = () => flatten(true);
        deep.onmessage = (e) => {
          if (e.data === 'ready') wrap.classList.add('deep');
          else if (e.data === 'tired') flatten();
        };
        const paper = canvas.transferControlToOffscreen();
        tell({ canvas: paper, size: 56, ratio: devicePixelRatio || 1, patient: how === 'always', mood: wrap.dataset.mood }, [paper]);
        deepRuns = false;
        rest();
      } catch {
        flatten(true);
      }
    };
    // Nothing of his starts until the page has finished and gone quiet.
    const quiet = () => {
      // Safari has no requestIdleCallback.
      if (typeof w.requestIdleCallback === 'function') requestIdleCallback(() => void begin(), { timeout: 8000 });
      else window.setTimeout(() => void begin(), 2500);
    };
    if (document.readyState === 'complete') quiet();
    else window.addEventListener('load', quiet, { once: true });
  }
  /** He is only drawn while he can be seen. */
  function rest() {
    const on = !wrap.hidden && !out && document.visibilityState === 'visible';
    if (on) deepen();
    if (!deep || on === deepRuns) return;
    deepRuns = on;
    tell({ run: on });
  }
  document.addEventListener('visibilitychange', rest);
  still.addEventListener('change', () => still.matches && flatten(true));

  head.addEventListener('pointerenter', () => {
    if (!open && awake() && !turn) perform('telling', 1200);
  });

  function ago(iso: string | null): string {
    const m = iso ? Math.round((Date.now() - Date.parse(iso)) / 60_000) : NaN;
    if (!Number.isFinite(m) || m < 1) return '';
    return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
  }

  /** The chat a thing he said is in. */
  const threadOf = (s: Say | undefined) => (s?.chat ? new URL(s.href, location.origin).searchParams.get('c') : null);
  let drawn = '';
  function fill(s: Say | undefined) {
    // Drawn again only when it has changed, or his place in a long answer would be lost.
    const as = s ? JSON.stringify([s.id, s.title, s.text, s.rich?.length]) : JSON.stringify(['new', recent.map((r) => r.id), says.length]);
    if (as === drawn) return;
    drawn = as;
    body.replaceChildren();
    body.scrollTop = 0;
    if (s) {
      body.append(el(s.chat ? 'p' : 'h2', s.chat ? 'asked' : 'title', s.title));
      const said = el('div', 'said');
      if (s.rich?.length) put(said, s.rich);
      else if (s.text) said.append(el('p', 'plain', s.text));
      else if (s.kind === 'dream') {
        const dots = el('p', 'dots');
        dots.setAttribute('aria-label', 'Working on it');
        dots.append(el('i', ''), el('i', ''), el('i', ''));
        said.append(dots);
      }
      body.append(said);
      return;
    }
    body.append(el('h2', 'title', 'What can I do for you?'));
    if (recent.length) {
      body.append(el('p', 'label', 'Go back to a chat'));
      const list = el('ul', 'recent');
      for (const r of recent) {
        const a = el('a', '');
        a.href = `/jkai?c=${encodeURIComponent(r.id)}`;
        a.append(el('span', 'name', r.title), el('span', 'when', ago(r.at) || 'now'));
        const li = el('li', '');
        li.append(a);
        list.append(li);
      }
      body.append(list);
    }
  }

  function draw() {
    at = Math.min(at, Math.max(0, says.length - 1));
    const s = fresh ? undefined : says[at];
    wrap.hidden = AWAY.test(location.pathname);
    // The face wears the most pressing thing until he is reading one of them.
    const shown = open ? s : says[0];
    wrap.classList.toggle('upset', !!shown?.upset);
    wear(moodOf(shown));
    card.hidden = !open;
    head.setAttribute('aria-expanded', String(open));
    head.setAttribute('aria-label', open ? 'Close jkai' : !shown ? 'Ask jkai' : shown.chat && shown.kind === 'told' ? 'jkai has answered you' : shown.asked ? 'jkai is thinking it over' : HINT[shown.kind]);
    const waiting = says.filter((x) => x.kind !== 'dream').length;
    count.textContent = waiting ? String(waiting) : '';
    attend();
    rest();
    if (!open) return;
    fill(s);
    const when = s && ago(s.at);
    const who = !s ? 'New chat' : s.chat ? (s.upset ? 'jkai got cut off' : s.kind === 'told' ? 'jkai has answered' : 'jkai is answering') : s.upset ? 'jkai got stuck' : s.asked ? 'jkai is thinking it over' : KICKER[s.kind];
    kicker.textContent = when ? `${who} · ${when}` : who;
    // From a new chat, one press back to what he was saying.
    const several = !fresh && says.length > 1;
    prev.hidden = !(several || (fresh && says.length > 0));
    prev.setAttribute('aria-label', fresh ? 'Back to what jkai said' : 'The one before');
    place.hidden = next.hidden = !several;
    place.textContent = `${at + 1}/${says.length}`;
    anew.hidden = !s;
    foot.hidden = !s;
    if (s) {
      go.href = s.href;
      go.textContent = s.kind === 'ask' ? 'Answer on the page' : s.chat ? 'Open the chat' : 'Open the page';
      later.textContent = s.kind === 'ask' ? 'Later' : s.kind === 'dream' ? 'Hide' : 'Got it';
    }
    const busy = !!s?.chat && s.kind === 'dream';
    form.hidden = busy;
    box.placeholder = threadOf(s) ? 'Reply…' : 'Ask jkai something new…';
    box.setAttribute('aria-label', threadOf(s) ? 'Reply to jkai' : 'Ask jkai something new');
  }

  // ── The rest of him ──
  // On the front page he is out on the page. The ring is empty until he is wanted.
  let out = false;
  let cheer = false;
  let arriving = 0;
  let met: JkaiBody | undefined;
  const ring = () => head.getBoundingClientRect();
  /** With his head through it, the bubble sits higher: his legs are underneath. */
  const lift = () => wrap.classList.toggle('up', !!met && !out);
  function inside() {
    clearTimeout(arriving);
    arriving = 0;
    if (!out) return;
    out = false;
    lift();
    rest();
    wrap.classList.remove('out');
    wrap.classList.add('pop');
    window.setTimeout(() => {
      wrap.classList.remove('pop');
      if (cheer) perform('celebrating', 2600);
      cheer = false;
    }, 600);
  }
  function attend() {
    const him = w.__srJkaiBody as JkaiBody | undefined;
    if (him !== met) {
      met = him;
      if (!him) {
        lift();
        return inside();
      }
      // He is on the page already.
      out = true;
      lift();
      wrap.classList.add('out');
    }
    if (!him) return;
    const wanted = open || says.some((s) => s.kind !== 'dream');
    if (wanted && out && !arriving) {
      // However that goes, his head is in the ring before long.
      arriving = window.setTimeout(inside, 5000);
      him.come(ring, inside);
    } else if (!wanted && !out && !turn) {
      out = true;
      lift();
      wrap.classList.add('out');
      him.go(ring);
    }
  }
  window.addEventListener('sr-jkai-body', () => draw());

  function toggle(to: boolean) {
    // An answer he has had open is one he has read.
    const read_ = open && !to && !fresh ? says[at] : undefined;
    open = to;
    at = 0;
    fresh = to && !says.some((s) => s.kind !== 'dream' || s.chat);
    trouble.textContent = '';
    if (read_?.chat && read_.kind === 'told') putAway(read_);
    draw();
    if (!open) head.focus({ preventScroll: true });
    else {
      if (fresh && matchMedia('(pointer: fine)').matches) box.focus({ preventScroll: true });
      void look();
    }
  }
  head.addEventListener('click', () => toggle(!open));
  shut.addEventListener('click', () => toggle(false));
  const step = (by: number) => {
    if (fresh) fresh = false;
    else at = (at + by + says.length) % says.length;
    draw();
  };
  prev.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  anew.addEventListener('click', () => {
    fresh = true;
    draw();
    box.focus({ preventScroll: true });
  });
  later.addEventListener('click', () => {
    const was = says[at];
    if (was) putAway(was);
    if (says.length) {
      draw();
      return;
    }
    // The last of it: a wink, and the bubble shuts.
    open = false;
    perform('winking', 1100);
    draw();
  });
  // Opening what he was told is reading it. A question stays until it is answered.
  go.addEventListener('click', () => {
    if (says[at]?.kind === 'told') putAway(says[at]);
  });

  // ── Asking him something ──
  const grow = () => {
    box.style.height = '';
    // Empty, or not on the screen yet, it is one line.
    if (box.value && box.scrollHeight > box.offsetHeight) box.style.height = `${Math.min(120, box.scrollHeight + 2)}px`;
    send.disabled = !box.value.trim() || sending;
  };
  let sending = false;
  async function post<T>(url: string, body_: object): Promise<T | null> {
    const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(body_), redirect: 'manual' }).catch(() => null);
    return res?.ok ? ((await res.json().catch(() => null)) as T | null) : null;
  }
  async function ask() {
    const q = box.value.trim();
    if (!q || sending) return;
    const to = fresh ? undefined : says[at];
    sending = true;
    trouble.textContent = '';
    grow();
    const thread = threadOf(to) ?? (await post<{ id: string }>('/api/jkai/conversations', { source: 'web' }))?.id;
    const got = thread ? await post<{ jobId?: string }>('/api/workflows/orchestrator/chat', { message: q, conversationId: thread }) : null;
    sending = false;
    if (!got?.jobId || !thread) {
      trouble.textContent = 'That did not send. Your words are still here: try again.';
      grow();
      return;
    }
    box.value = '';
    grow();
    mineToo(got.jobId);
    if (to?.chat) putAway(to);
    const say: Say = { id: `chat:now:${got.jobId}`, kind: 'dream', asked: true, chat: true, title: q.slice(0, 140), text: '', at: new Date().toISOString(), href: `/jkai?c=${encodeURIComponent(thread)}` };
    sent = { say, till: Date.now() + 20_000 };
    says = [say, ...says];
    at = 0;
    fresh = false;
    lookedAt = Date.now();
    draw();
    again();
  }
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    void ask();
  });
  box.addEventListener('input', grow);
  box.addEventListener('keydown', (e) => {
    // The page's own shortcuts are not for what he types here.
    e.stopPropagation();
    if (e.key === 'Escape') toggle(false);
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      void ask();
    }
  });
  grow();
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && open) toggle(false);
  });
  document.addEventListener('pointerdown', (e) => {
    // Not on a half-written question.
    if (open && !box.value.trim() && !e.composedPath().includes(host)) toggle(false);
  });

  // ── Asking ──
  async function read<T>(url: string): Promise<{ status: number; body: T | null }> {
    try {
      const res = await fetch(url, { headers: { accept: 'application/json' }, redirect: 'manual' });
      // A redirect is the way to the sign-in page.
      if (res.type === 'opaqueredirect') return { status: 401, body: null };
      return { status: res.status, body: res.ok ? ((await res.json()) as T) : null };
    } catch {
      return { status: 0, body: null };
    }
  }
  type Thinking = {
    now?: Array<{ id: string; kind: string; title: string; status: string; step?: string; since: string; href: string }>;
    lately?: Array<{ id: string; kind: string; title: string; came: string; at: string; href: string }>;
  };

  /** Core's words for a run that failed. Worth saying only of a question of his own. */
  const NO_GOOD = 'It could not finish.';

  let timer = 0;
  let failed = 0;
  // One cheer for each find, not one on every page he opens until he reads it.
  const CHEERED = 'sr-jkai-head-cheered';
  const cheered = new Set<string>();
  try {
    for (const id of JSON.parse(localStorage.getItem(CHEERED) || '[]') as string[]) cheered.add(id);
  } catch {
    /* he cheers again */
  }
  async function look() {
    clearTimeout(timer);
    if (document.visibilityState !== 'visible') return;
    lookedAt = Date.now();
    if (!AWAY.test(location.pathname)) {
      const [mine, his] = await Promise.all([read<{ says: Say[]; recent: RecentChat[]; chat: ChatSays[] | null; now: string }>('/api/needs/head'), read<Thinking>('/api/jkai/thinking')]);
      // Signed out, or somebody else now: stop, and leave nothing on the screen.
      if (mine.status === 401 || mine.status === 403) {
        says = [];
        flatten(true);
        host.remove();
        return;
      }
      failed = mine.body || his.body ? 0 : failed + 1;
      if (mine.body) recent = mine.body.recent ?? [];
      const gone = seen();
      const wasAsking = says.some((s) => s.kind === 'ask');
      const had = new Set(says.map((s) => s.id));
      const reading = open ? says[at]?.id : undefined;
      const main = mine.body ? mine.body.says : says.filter((s) => !/^(think|chat):/.test(s.id));
      const job = (his.body?.now ?? []).find((j) => j.status === 'running');
      // Only what came to something: "nothing better" is not worth a tap on the shoulder.
      const told = (his.body?.lately ?? [])
        .filter((f) => (f.came === NO_GOOD ? f.kind === 'asked' : !/^(Stopped|Nothing better|Dropped)/.test(f.came)))
        .map((f): Say => ({ id: `think:${f.id}`, kind: 'told', title: f.title, text: f.came, at: f.at, href: f.href, ...(f.came === NO_GOOD ? { upset: true } : {}) }));
      says = [
        ...main.filter((s) => s.kind === 'ask'),
        ...(mine.body?.chat ? brought(mine.body.chat, mine.body.now) : says.filter((s) => s.chat)),
        ...told,
        ...main.filter((s) => s.kind === 'told'),
        ...(job ? [{ id: `think:now:${job.id}`, kind: 'dream' as const, asked: job.kind === 'asked', title: job.title, text: job.step ?? '', at: job.since, href: job.href }] : main.filter((s) => s.kind === 'dream')),
      ].filter((s) => !gone[s.id]);
      if (reading) at = Math.max(0, says.findIndex((s) => jobOf(s.id) === jobOf(reading)));
      if (open && !says.length) fresh = true;
      const asking = says.find((s) => s.kind === 'ask');
      live.textContent = asking && !wasAsking ? `jkai is asking: ${asking.title}` : '';
      draw();
      // Something good he has not seen yet is worth a cheer.
      const good = says.find((s) => s.kind === 'told' && !s.upset && !s.chat && !had.has(s.id) && !cheered.has(s.id));
      for (const s of says) if (s.kind === 'told') cheered.add(s.id);
      try {
        localStorage.setItem(CHEERED, JSON.stringify([...cheered].slice(-100)));
      } catch {
        /* private mode */
      }
      if (good && !asking && !wrap.hidden) {
        // Not before he is there to do it.
        if (out) cheer = true;
        else perform('celebrating', 2600);
      }
    }
    again();
  }
  /** Every few seconds while an answer is on its way, for that alone; otherwise every minute. */
  const coming = () => says.some((s) => s.chat && s.kind === 'dream');
  let lookedAt = 0;
  function again() {
    clearTimeout(timer);
    if (coming() && Date.now() - lookedAt < POLL_MS) timer = window.setTimeout(listen, 4_000);
    else timer = window.setTimeout(look, coming() ? 0 : POLL_MS * Math.min(5, 1 + failed));
  }
  async function listen() {
    if (document.visibilityState !== 'visible') return;
    const got = await read<{ chat: ChatSays[] | null; now: string }>('/api/needs/head?chat=1');
    if (got.status === 401 || got.status === 403) return void look();
    if (got.body?.chat) {
      const reading = open ? says[at] : undefined;
      const gone = seen();
      const chat = brought(got.body.chat, got.body.now).filter((s) => !gone[s.id]);
      says = [...says.filter((s) => s.kind === 'ask'), ...chat, ...says.filter((s) => s.kind !== 'ask' && !s.chat)];
      // Watching one being answered, he is shown the answer.
      if (reading) at = Math.max(0, says.findIndex((s) => jobOf(s.id) === jobOf(reading.id)));
      draw();
    }
    again();
  }
  document.addEventListener('visibilitychange', () => void look());
  window.addEventListener('storage', (e) => {
    if (e.key !== SEEN) return;
    const gone = seen();
    says = says.filter((s) => !gone[s.id]);
    draw();
  });
  // These apps change page without loading one.
  stamp();
  window.addEventListener('pagehide', stamp);
  setInterval(() => {
    stamp();
    if (location.pathname === path) return;
    path = location.pathname;
    open = false;
    fresh = false;
    draw();
    void look();
  }, 1000);

  document.body.append(host);
  draw();
  void look();
  window.setTimeout(blink, 1500);
  window.setTimeout(wander, 3000);
}

const CSS = `
:host{all:initial}
.wrap{position:fixed;right:max(16px,env(safe-area-inset-right));bottom:calc(16px + env(safe-area-inset-bottom));z-index:980;display:flex;flex-direction:column;align-items:flex-end;gap:12px;font-family:var(--font-body,'Atkinson Hyperlegible Next',system-ui,sans-serif);color:#ede4d4;pointer-events:none}
[hidden]{display:none!important}
/* The height of this, and the 16px under it, are known to Errand.svelte. */
.up{transform:translateY(-16px)}
.wrap>*{pointer-events:auto}
.face{position:relative;width:56px;height:56px;padding:0;border:0;border-radius:50%;background:#ede4d4;cursor:pointer;box-shadow:0 0 0 2px #e8863a,0 6px 20px rgba(0,0,0,.3)}
.dreaming .face,.thinking .face,.resting .face{box-shadow:0 0 0 2px #2f8f86,0 6px 20px rgba(0,0,0,.3)}
.hole{position:absolute;inset:0;overflow:hidden;border-radius:50%}
.hole svg,.hole canvas{display:block;width:100%;height:100%}
.hole canvas{position:absolute;inset:0;visibility:hidden}
.deep .hole canvas{visibility:visible}
.deep .hole svg,.out .hole canvas{visibility:hidden}
.gone{display:none}
.out .hole{background:#1f1711}
.out .hole svg,.out .puff{display:none!important}
.out .gone{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;gap:5px}
.gone i,.dots i{width:7px;height:7px;border-radius:50%;background:#ede4d4}
.count{position:absolute;top:-5px;right:-5px;min-width:20px;height:20px;padding:0 5px;box-sizing:border-box;border-radius:10px;background:#c4570a;color:#fff;font:700 12px/20px var(--font-mono,ui-monospace,monospace);text-align:center}
.count:empty,.puff{display:none}
.party{display:none}
.dreaming .puff,.thinking .puff{display:block;position:absolute;left:-14px;top:-12px;width:26px;height:24px}
.puff i{position:absolute;border-radius:50%;background:#ede4d4;border:2px solid #2f8f86;box-sizing:border-box}
.puff i:nth-child(1){width:7px;height:7px;right:0;bottom:0}
.puff i:nth-child(2){width:10px;height:10px;right:8px;top:7px}
.puff i:nth-child(3){width:14px;height:14px;left:-6px;top:-6px}
.card{display:flex;flex-direction:column;width:min(400px,calc(100vw - 32px));max-height:min(70vh,580px);max-height:min(70dvh,580px);box-sizing:border-box;background:#1f1711;border:1px solid rgba(237,228,212,.16);border-radius:20px 20px 6px 20px;box-shadow:0 18px 50px rgba(0,0,0,.42),0 2px 8px rgba(0,0,0,.25);overflow:hidden;font-size:15px;line-height:1.5}
.top{display:flex;align-items:center;gap:2px;padding:8px 8px 8px 18px;border-bottom:1px solid rgba(237,228,212,.1)}
.kicker{flex:1;min-width:0;margin:0;font-size:13px;line-height:1.4;font-weight:600;color:#f0a565}
.dreaming .kicker,.thinking .kicker,.resting .kicker{color:#7fcdc4}
.place{font-size:12px;color:#c9bcab;font-variant-numeric:tabular-nums}
.tool{display:grid;place-items:center;width:30px;height:30px;padding:0;border:0;border-radius:50%;background:transparent;color:#c9bcab;cursor:pointer}
.tool:hover{background:rgba(237,228,212,.1);color:#ede4d4}
.body{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:14px 18px 6px;scrollbar-width:thin;scrollbar-color:rgba(237,228,212,.3) transparent;overflow-wrap:anywhere}
.title{margin:0 0 8px;font-size:17px;line-height:1.35;font-weight:700}
.asked{width:fit-content;max-width:88%;box-sizing:border-box;margin:0 0 12px auto;padding:7px 12px;border-radius:14px 14px 4px 14px;background:rgba(237,228,212,.1);font-size:14px;line-height:1.4}
.said p,.said ul,.said ol,.said pre,.said blockquote,.wide{margin:0 0 10px}
.said h3{margin:14px 0 6px;font-size:15px;line-height:1.35;font-weight:700}
.said h3:first-child{margin-top:0}
.said .plain{white-space:pre-line}
.said ul,.said ol{padding-left:20px}
.said li{margin:3px 0}
.said li p{margin:0}
.said a{color:#7fcdc4;text-underline-offset:2px}
.said code{padding:1px 5px;border-radius:5px;background:rgba(237,228,212,.1);font:13px/1.5 var(--font-mono,ui-monospace,monospace)}
.said pre{overflow-x:auto;padding:10px 12px;border-radius:10px;background:rgba(0,0,0,.35);font:13px/1.5 var(--font-mono,ui-monospace,monospace);overflow-wrap:normal}
.said blockquote{padding-left:12px;border-left:2px solid rgba(237,228,212,.3);color:#d5c9b8}
.said hr{height:1px;margin:14px 0;border:0;background:rgba(237,228,212,.16)}
.wide{overflow-x:auto;border:1px solid rgba(237,228,212,.16);border-radius:10px;scrollbar-width:thin;scrollbar-color:rgba(237,228,212,.3) transparent}
.said table{width:100%;border-collapse:collapse;font-size:13.5px;line-height:1.4;font-variant-numeric:tabular-nums;overflow-wrap:normal}
.said th,.said td{padding:7px 11px;text-align:left;vertical-align:top;max-width:220px}
.said th{background:rgba(237,228,212,.08);font-weight:600;white-space:nowrap}
.said tr+tr td{border-top:1px solid rgba(237,228,212,.1)}
.dots{display:flex;gap:5px;padding:6px 0}
.dots i{background:#7fcdc4}
.label{margin:12px 0 4px;font-size:13px;color:#c9bcab}
.recent{list-style:none;margin:0 -10px 6px;padding:0}
.recent a{display:flex;align-items:baseline;gap:12px;padding:7px 10px;border-radius:10px;color:#ede4d4;text-decoration:none;font-size:14.5px}
.recent a:hover{background:rgba(237,228,212,.08)}
.name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.when{flex:none;font-size:12.5px;color:#c9bcab}
.foot{display:flex;gap:6px;padding:4px 18px 10px}
.small{box-sizing:border-box;min-height:28px;padding:4px 11px;border:1px solid rgba(237,228,212,.24);border-radius:14px;background:transparent;color:#ede4d4;font:500 13px/18px var(--font-body,'Atkinson Hyperlegible Next',system-ui,sans-serif);text-decoration:none;cursor:pointer}
.small:hover{background:rgba(237,228,212,.1)}
.foot a.small{border-color:transparent;background:#e8863a;color:#1a1008;font-weight:600}
.foot a.small:hover{background:#f09a55}
.trouble{margin:0;padding:0 18px 8px;font-size:13px;color:#ffb59a}
.trouble:empty{display:none}
.ask{position:relative;margin:0 12px 12px}
.box{display:block;width:100%;height:42px;box-sizing:border-box;padding:10px 44px 10px 15px;border:1px solid rgba(237,228,212,.24);border-radius:21px;background:rgba(0,0,0,.25);color:#ede4d4;font:15px/20px var(--font-body,'Atkinson Hyperlegible Next',system-ui,sans-serif);resize:none;scrollbar-width:none}
.box::placeholder{color:#b3a797;opacity:1}
.send{position:absolute;right:6px;bottom:6px;display:grid;place-items:center;width:30px;height:30px;padding:0;border:0;border-radius:50%;background:#e8863a;color:#1a1008;cursor:pointer}
.send:disabled{background:rgba(237,228,212,.12);color:#b3a797;cursor:default}
.face:focus-visible,.tool:focus-visible,.small:focus-visible,.send:focus-visible,.recent a:focus-visible,.said a:focus-visible{outline:2px solid #fff;outline-offset:2px}
.box:focus-visible,.body:focus-visible,.wide:focus-visible{outline:2px solid #7fcdc4;outline-offset:-1px}
@media (pointer:coarse){.tool,.send{width:38px;height:38px}.small{min-height:38px;padding:9px 15px;border-radius:19px}.box{height:46px;padding:12px 50px 12px 16px;border-radius:23px;font-size:16px}.send{right:4px;bottom:4px}.recent a{padding:11px 10px}}
.live{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
@media print{.wrap{display:none}}
@media (prefers-reduced-motion:no-preference){
.wrap{transition:transform .25s ease-out}
.face{animation:jk-in .35s ease-out}
.card{animation:jk-card .18s ease-out;transform-origin:100% 100%}
.pop .hole svg,.pop .hole canvas{animation:jk-pop .5s cubic-bezier(.2,1.5,.4,1)}
.dots i,.thinking .gone i{animation:jk-dot 1.2s ease-in-out infinite}
.dots i:nth-child(2),.gone i:nth-child(2){animation-delay:.15s!important}
.dots i:nth-child(3),.gone i:nth-child(3){animation-delay:.3s!important}
.puff i{animation:jk-puff 3s ease-in-out infinite}
.puff i:nth-child(2){animation-delay:.3s}
.puff i:nth-child(3){animation-delay:.6s}
.celebrating .party{display:block;position:absolute;left:50%;top:40%;z-index:-1}
.party i{position:absolute;width:8px;height:8px;animation:jk-party 1.25s ease-out 2 both}
.party i:nth-child(1){--x:-56px;--y:-15px;background:#e8863a;animation-delay:0.00s}
.party i:nth-child(2){--x:-63px;--y:-34px;background:#2f8f86;animation-delay:0.07s}
.party i:nth-child(3){--x:-64px;--y:-58px;background:#ede4d4;animation-delay:0.14s}
.party i:nth-child(4){--x:-33px;--y:-48px;background:#c4570a;animation-delay:0.21s}
.party i:nth-child(5){--x:-25px;--y:-67px;background:#6fc4bb;animation-delay:0.00s}
.party i:nth-child(6){--x:-10px;--y:-85px;background:#8f5a30;animation-delay:0.07s}
.party i:nth-child(7){--x:7px;--y:-58px;background:#e8863a;animation-delay:0.14s}
.party i:nth-child(8){--x:25px;--y:-68px;background:#2f8f86;animation-delay:0.21s}
.party i:nth-child(9){--x:48px;--y:-71px;background:#ede4d4;animation-delay:0.00s}
.party i:nth-child(10){--x:43px;--y:-39px;background:#c4570a;animation-delay:0.07s}
.party i:nth-child(11){--x:63px;--y:-35px;background:#6fc4bb;animation-delay:0.14s}
.party i:nth-child(12){--x:83px;--y:-23px;background:#8f5a30;animation-delay:0.21s}
@keyframes jk-party{0%{transform:none;opacity:0}15%{opacity:1}60%{transform:translate(var(--x),var(--y)) rotate(200deg);opacity:1}100%{transform:translate(var(--x),calc(var(--y) + 26px)) rotate(320deg);opacity:0}}
@keyframes jk-card{from{transform:translateY(8px) scale(.97);opacity:0}}
@keyframes jk-pop{from{transform:translateY(100%)}}
@keyframes jk-dot{0%,60%,100%{opacity:.35;transform:none}30%{opacity:1;transform:translateY(-3px)}}
@keyframes jk-in{from{transform:translateY(24px) scale(.6);opacity:0}}
@keyframes jk-puff{0%,100%{opacity:.35}50%{opacity:1}}
}
${FACE_CSS}`;

/** The script body: the function serialised, with the face and the styles beside it. `__name` is what some bundlers wrap a function in to keep its name. */
export function headScript(): string {
  return `/* jkai's head. See SR-Main src/lib/jkai-head/client.ts */\n(function () {\n  var __name = function (f) { return f; };\n  (${runHead.toString()})(${JSON.stringify({ face: FACE_SVG, css: CSS } satisfies HeadConfig)});\n})();\n`;
}
