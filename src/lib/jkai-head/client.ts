// src/lib/jkai-head/client.ts
//
// jkai's head: it floats in the corner of every page while he is daydreaming,
// has something to tell him or is holding for an answer, opens into a bubble
// with the message, and from there to the page itself. Plain DOM in a shadow
// root, because it runs in applications that share nothing else: it takes their
// colours where they have the site's tokens and its own where they do not.
//
// `runHead` is serialised with `toString()` (as `$lib/analytics/project-tracker`
// is), so it may reference nothing outside itself. Styles go in as a
// constructed sheet, which a page's Content-Security-Policy does not refuse.

import { FACE_CSS, FACE_SVG, type Mood } from './face';
import type { ChatSays, HeadSays } from './head';

export interface HeadConfig {
  face: string;
  css: string;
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
  function brought(chat: ChatSays[], serverNow: string): Say[] {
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
  card.setAttribute('aria-label', 'From jkai');
  const kicker = el('p', 'kicker');
  const title = el('h2', 'title');
  const text = el('p', 'text');
  const foot = el('div', 'foot');
  const go = el('a', 'go', 'Open the page');
  const later = el('button', 'plain', 'Got it');
  const next = el('button', 'plain next');
  const shut = el('button', 'shutx', '×');
  shut.setAttribute('aria-label', 'Close');
  foot.append(go, later, next);
  card.append(shut, kicker, title, text, foot);
  const head = el('button', 'face');
  head.setAttribute('aria-controls', 'card');
  head.innerHTML = CFG.face;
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

  const KICKER = { ask: 'jkai is asking', told: 'jkai found something', dream: 'jkai is daydreaming' };
  const HINT = { ask: 'jkai has a question for you', told: 'jkai has something to tell you', dream: 'jkai is daydreaming' };

  // ── What his face is doing ──
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  const chance = (from: number, to: number) => from + Math.random() * (to - from);
  /** A short turn (a cheer, a wink) worn over the mood until it is over. */
  let turn: { mood: Mood; till: number } | null = null;
  let turnTimer = 0;
  let going = false;
  const HELD_LONG = 2 * 3_600_000;
  function moodOf(s: Say): Mood {
    if (s.upset) return 'worried';
    if (s.kind === 'told') return 'telling';
    if (s.kind === 'dream') return s.asked ? 'thinking' : 'dreaming';
    // Left holding for hours, he starts to look it.
    return s.at && Date.now() - Date.parse(s.at) > HELD_LONG ? 'worried' : 'asking';
  }
  function wear(mood: Mood) {
    const now = turn && turn.till > Date.now() ? turn.mood : mood;
    if (wrap.dataset.mood === now) return;
    wrap.dataset.mood = now;
    wrap.className = `wrap ${now}`;
    glance(now === 'thinking' ? 2.2 : 0, now === 'thinking' ? -2.4 : 0);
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
      if (far < 260) glance((dx / Math.max(far, 40)) * 2.6, (dy / Math.max(far, 40)) * 2.2);
      else if (near) glance(0, 0);
      near = far < 260;
    },
    { passive: true },
  );
  head.addEventListener('pointerenter', () => {
    if (!open && awake() && !turn) perform('telling', 1200);
  });

  function ago(iso: string | null): string {
    const m = iso ? Math.round((Date.now() - Date.parse(iso)) / 60_000) : NaN;
    if (!Number.isFinite(m) || m < 1) return '';
    return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
  }

  function draw() {
    at = Math.min(at, Math.max(0, says.length - 1));
    const s = says[at];
    // He is still waving goodbye.
    if (!s && going) return;
    wrap.hidden = !s || AWAY.test(location.pathname);
    if (!s) {
      open = false;
      return;
    }
    // The face wears the most pressing thing until he is reading one of them.
    const shown = open ? s : says[0];
    wrap.classList.toggle('upset', !!shown.upset);
    wear(moodOf(shown));
    card.hidden = !open;
    head.setAttribute('aria-expanded', String(open));
    head.setAttribute('aria-label', open ? 'Close jkai’s message' : shown.chat && shown.kind === 'told' ? 'jkai has answered you' : shown.asked ? 'jkai is thinking it over' : HINT[shown.kind]);
    const waiting = says.filter((x) => x.kind !== 'dream').length;
    count.textContent = waiting > 1 ? String(waiting) : '';
    const when = ago(s.at);
    const who = s.chat ? (s.upset ? 'jkai got cut off' : s.kind === 'told' ? 'jkai has answered' : 'jkai is answering') : s.upset ? 'jkai got stuck' : s.asked ? 'jkai is thinking it over' : KICKER[s.kind];
    kicker.textContent = when ? `${who} · ${when}` : who;
    title.textContent = s.title;
    text.textContent = s.text;
    text.hidden = !s.text;
    go.href = s.href;
    go.textContent = s.kind === 'ask' ? 'Answer on the page' : s.chat ? 'Open the chat' : 'Open the page';
    later.textContent = s.kind === 'ask' ? 'Later' : s.kind === 'dream' ? 'Hide' : 'Got it';
    next.hidden = says.length < 2;
    next.textContent = `${at + 1} of ${says.length} ›`;
  }

  function toggle(to: boolean) {
    open = to;
    at = 0;
    draw();
    if (!open) head.focus({ preventScroll: true });
  }
  head.addEventListener('click', () => toggle(!open));
  shut.addEventListener('click', () => toggle(false));
  next.addEventListener('click', () => {
    at = (at + 1) % says.length;
    draw();
  });
  later.addEventListener('click', () => {
    const was = says[at];
    if (was) putAway(was);
    if (says.length) {
      draw();
      return;
    }
    // The last of it: a wink, and he is off.
    open = false;
    card.hidden = true;
    count.textContent = '';
    going = true;
    perform('winking', 1100, () => (going = false));
    if (still.matches) draw();
  });
  // Opening what he was told is reading it. A question stays until it is answered.
  go.addEventListener('click', () => {
    if (says[at]?.kind === 'told') putAway(says[at]);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && open) toggle(false);
  });
  document.addEventListener('pointerdown', (e) => {
    if (open && !e.composedPath().includes(host)) {
      open = false;
      draw();
    }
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
      const [mine, his] = await Promise.all([read<{ says: Say[]; chat: ChatSays[] | null; now: string }>('/api/needs/head'), read<Thinking>('/api/jkai/thinking')]);
      // Signed out, or somebody else now: stop, and leave nothing on the screen.
      if (mine.status === 401 || mine.status === 403) {
        says = [];
        draw();
        return;
      }
      failed = mine.body || his.body ? 0 : failed + 1;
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
      if (reading) at = Math.max(0, says.findIndex((s) => s.id === reading));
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
      if (good && !asking && !wrap.hidden) perform('celebrating', 2600);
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
      const same = reading?.id.replace('chat:now:', 'chat:');
      if (same) at = Math.max(0, says.findIndex((s) => s.id === reading?.id || s.id === same));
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
    draw();
    void look();
  }, 1000);

  document.body.append(host);
  void look();
  window.setTimeout(blink, 1500);
  window.setTimeout(wander, 3000);
}

const CSS = `
:host{all:initial}
.wrap{position:fixed;right:max(16px,env(safe-area-inset-right));bottom:calc(16px + env(safe-area-inset-bottom));z-index:980;display:flex;flex-direction:column;align-items:flex-end;gap:12px;font-family:var(--font-body,'Atkinson Hyperlegible Next',system-ui,sans-serif);color:#ede4d4;pointer-events:none}
.wrap[hidden],.card[hidden],.text[hidden],.next[hidden]{display:none}
.wrap>*{pointer-events:auto}
.face{position:relative;width:64px;height:64px;padding:0;border:3px solid #e8863a;border-radius:50%;background:#ede4d4;cursor:pointer;box-shadow:0 4px 16px rgba(0,0,0,.35)}
.dreaming .face,.thinking .face{border-color:#2f8f86}
.face svg{display:block;width:100%;height:100%;border-radius:50%}
.count{position:absolute;top:-6px;right:-6px;min-width:22px;height:22px;padding:0 6px;box-sizing:border-box;border-radius:11px;background:#c4570a;color:#fff;font:700 13px/22px var(--font-mono,ui-monospace,monospace);text-align:center}
.count:empty,.puff{display:none}
.party{display:none}
.dreaming .puff,.thinking .puff{display:block;position:absolute;left:-14px;top:-12px;width:26px;height:24px}
.puff i{position:absolute;border-radius:50%;background:#ede4d4;border:2px solid #2f8f86;box-sizing:border-box}
.puff i:nth-child(1){width:7px;height:7px;right:0;bottom:0}
.puff i:nth-child(2){width:10px;height:10px;right:8px;top:7px}
.puff i:nth-child(3){width:14px;height:14px;left:-6px;top:-6px}
.card{position:relative;width:min(340px,calc(100vw - 32px));max-height:min(60vh,420px);overflow:auto;box-sizing:border-box;padding:16px;background:#1a1008;border:2px solid #e8863a;box-shadow:0 8px 32px rgba(0,0,0,.45)}
.dreaming .card,.thinking .card{border-color:#2f8f86}
.kicker{margin:0 32px 8px 0;font:500 13px/1.4 var(--font-mono,ui-monospace,monospace);color:#e8863a}
.dreaming .kicker,.thinking .kicker{color:#6fc4bb}
.title{margin:0;font-size:19px;line-height:1.3;font-weight:700;overflow-wrap:anywhere}
.text{margin:8px 0 0;font-size:16px;line-height:1.5;white-space:pre-line;overflow-wrap:anywhere}
.foot{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:16px}
.go,.plain{min-height:44px;box-sizing:border-box;padding:10px 14px;font:700 16px/1.4 var(--font-body,'Atkinson Hyperlegible Next',system-ui,sans-serif);cursor:pointer;text-decoration:none}
.go{background:#e8863a;color:#1a1008;border:2px solid #e8863a}
.plain{background:transparent;color:#ede4d4;border:2px solid rgba(237,228,212,.4)}
.next{margin-left:auto;border-color:transparent;padding:10px 4px;font-weight:400}
.shutx{position:absolute;top:4px;right:4px;width:44px;height:44px;border:0;background:transparent;color:#ede4d4;font-size:24px;line-height:1;cursor:pointer}
.face:focus-visible,.go:focus-visible,.plain:focus-visible,.shutx:focus-visible{outline:3px solid #fff;outline-offset:2px}
.live{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
@media print{.wrap{display:none}}
@media (prefers-reduced-motion:no-preference){
.face{animation:jk-in .35s ease-out}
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
@keyframes jk-in{from{transform:translateY(24px) scale(.6);opacity:0}}
@keyframes jk-puff{0%,100%{opacity:.35}50%{opacity:1}}
}
${FACE_CSS}`;

/** The script body: the function serialised, with the face and the styles beside it. `__name` is what some bundlers wrap a function in to keep its name. */
export function headScript(): string {
  return `/* jkai's head. See SR-Main src/lib/jkai-head/client.ts */\n(function () {\n  var __name = function (f) { return f; };\n  (${runHead.toString()})(${JSON.stringify({ face: FACE_SVG, css: CSS } satisfies HeadConfig)});\n})();\n`;
}
