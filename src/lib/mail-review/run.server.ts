// src/lib/mail-review/run.server.ts
//
// A review, a slice at a time. The `mail-review` heartbeat calls `slice` every
// minute; with no run, or one that waits for him, it does nothing. A mailbox of
// twenty years outlasts any request and any release, so the place it has got to
// is in the database and every batch is kept with it (`keepBatch`).
//
//   counting  free: how many emails the past twelve months hold
//   counted   waits for him to press Start and choose the most it may spend
//   reading   newest month first; then who sends the marketing
//   finding   a theme at a time; every `WRITE_EVERY` emails, then back to reading
//   ready     waits for his yes or no
//
// A search of older email (`run.search`) is done first, whatever the phase, and
// leaves the phase where it was. He asked for that one just now.

import { ownerTodayIso } from './today';
import type { ReviewMail } from './gmail.server';
import type { Answer, Question } from './model.server';
import {
  FIND_SYSTEM, GROUPS_PER_QUESTION, LATEST, READ_BATCH, READ_SYSTEM, SEARCH_QUESTIONS, SEARCH_READS, SEARCH_SYSTEM, SITE_MODEL, THEMES, WRITE_EVERY,
  doneSoFar, dueGroups, endSearch, findPrompt, findSystemFor, groupAll, knownWith, laneQuery, monthSpan, nextMonth, notePace, olderQuery, passOver, pickEvenly, readFindings, readQueries, readSystemFor, sinceOf, totals, readPrompt, readReply, senderDomain, senderName,
  type Finding, type KnownMemory, type Now, type OpenedMail, type Run, type Search, type Signal,
} from './review';

export interface Deps {
  mail: ReviewMail;
  ask(q: Question, system: string, prompt: string, choice: string): Promise<Answer>;
  /** Why to wait before asking more of a subscription, or null. */
  short(choice: string): Promise<string | null>;
  known(): Promise<KnownMemory[]>;
  store: Pick<typeof import('./store.server'), 'loadRun' | 'updateRun' | 'keepSearch' | 'keepBatch' | 'keepFindings' | 'loadSignals' | 'loadBrands' | 'loadFindings' | 'loadWritten' | 'loadNow' | 'keepNow'>;
  now(): Date;
}

/** Opened together. Gmail allows about fifty messages a second. */
const OPEN_AT_ONCE = 5;
const ASK_AT_ONCE = 3;
/** Emails kept at a time: a crash reads at most these again. */
const BATCH = 36;
const MARKETING_BATCH = 200;
/** Tries in a row that got nowhere, a minute apart, before it stops and says so. */
const GIVE_UP = 10;

export async function liveDeps(): Promise<Deps> {
  const [{ reviewMail }, { ask, planIsShort }, store, { retrieveMemories }] = await Promise.all([
    import('./gmail.server'), import('./model.server'), import('./store.server'), import('$lib/jkai/memory/retrieve.server'),
  ]);
  return {
    mail: reviewMail, ask, short: planIsShort, store,
    known: async () => (await retrieveMemories('', undefined, 100)).map((m) => ({ id: m.id, content: m.content, category: m.category })),
    now: () => new Date(),
  };
}

async function pool<T, R>(list: T[], lanes: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(list.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(lanes, list.length) }, async () => {
    while (next < list.length) {
      const i = next++;
      out[i] = await work(list[i]);
    }
  }));
  return out;
}

/** A try that got nowhere: the place is kept, and it is tried again next minute until `GIVE_UP`. */
const stumble = (deps: Deps, id: string, why: string, usd = 0) =>
  deps.store.updateRun(id, (r) => {
    r.usd += usd;
    if (++r.failures < GIVE_UP) return;
    r.failures = 0;
    r.paused = true;
    r.stopped = `${why} Nothing is lost: resume to carry on from here.`;
  });

/** Tell the page. Never a reason for the work to fail. */
async function tell(deps: Deps, id: string, doing: string, answered = 0, asked = 0, fresh: Signal[] = []): Promise<void> {
  try {
    const latest: Now['latest'] = fresh.map(({ day, type, about, who, what }) => ({ day, type, about, who, what }));
    await deps.store.keepNow(id, { at: deps.now().toISOString(), doing, answered, asked, latest: [...latest, ...((await deps.store.loadNow())?.latest ?? [])].slice(0, LATEST) });
  } catch (err) {
    console.warn('[mail-review] could not say where it is:', said(err));
  }
}

const monthName = (m: string) => new Date(`${m}-01T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

const said = (err: unknown) => (err instanceof Error ? err.message : String(err)).slice(0, 200);

/** Is there anything to do without him? */
export const hasWork = (run: Run): boolean => !!run.search || (!run.paused && (run.phase === 'counting' || run.phase === 'reading' || run.phase === 'finding'));

/** Work for about `forMs`. Returns what was done, in counts only. */
export async function slice(deps: Deps, forMs: number): Promise<{ phase: Run['phase'] | 'none'; worked: boolean; read: number; found: number }> {
  const began = Date.now();
  let run = await deps.store.loadRun();
  const first = run?.read ?? 0;
  let found = 0;
  let worked = false;
  while (run && hasWork(run)) {
    const id: string = run.id;
    const searching: Search | null = run.search ?? null;
    const failures: number = searching?.failures ?? run.failures;
    try {
      if (searching || run.phase !== 'counting') {
        const why = await deps.short(run.choice ?? SITE_MODEL);
        if (why !== (run.waiting ?? null)) run = await deps.store.updateRun(id, (r) => { r.waiting = why; });
        if (why || !run) break;
      }
      worked = true;
      if (searching) ({ run, found } = await searchOn(deps, run, searching, found));
      else if (run.phase === 'counting') run = await countYear(deps, run);
      else if (!run.span) run = await countSpan(deps, run);
      else if (run.phase === 'reading') run = await readOn(deps, run);
      else ({ run, found } = await findOn(deps, run, found));
    } catch (err) {
      // Gmail or the database. If it is the database this throws too, and the job says so.
      console.warn('[mail-review] stumbled:', said(err));
      run = searching
        ? await stumbleSearch(deps, id, searching, `it could not read the mailbox (${said(err)})`)
        : await stumble(deps, id, `It could not read the mailbox (${said(err)}).`);
      break;
    }
    if (run && (run.search?.failures ?? run.failures) > failures) break;
    if (Date.now() - began >= forMs) break;
  }
  return { phase: run?.phase ?? 'none', worked, read: Math.max(0, (run?.read ?? 0) - first), found };
}

async function countYear(deps: Deps, run: Run): Promise<Run | null> {
  const { a, year } = run.count;
  const account = run.accounts[a];
  const since = sinceOf(run);
  const first = Number(since.slice(0, 4));
  const from = year <= first ? `${since}-01` : `${year}-01-01`;
  const [mail, marketing] = [
    await deps.mail.ids(account.id, laneQuery('mail', from, `${year + 1}-01-01`)),
    await deps.mail.ids(account.id, laneQuery('marketing', from, `${year + 1}-01-01`)),
  ];
  const last = year <= first && a + 1 >= run.accounts.length;
  return deps.store.updateRun(run.id, (r) => {
    if (r.phase !== 'counting' || r.count.a !== a || r.count.year !== year) return false;
    const c = (r.counts[year] ??= { mail: 0, marketing: 0 });
    r.failures = 0;
    c.mail += mail.length;
    c.marketing += marketing.length;
    r.count = year <= first ? { a: a + 1, year: deps.now().getUTCFullYear() } : { a, year: year - 1 };
    if (last) {
      r.phase = 'counted';
      r.span = totals(r);
    }
  });
}

/** A run that counted every year, before it read only the last one: what the months it reads hold. */
async function countSpan(deps: Deps, run: Run): Promise<Run | null> {
  const span = { mail: 0, marketing: 0 };
  for (const account of run.accounts) {
    for (const lane of ['mail', 'marketing'] as const) {
      span[lane] += (await deps.mail.ids(account.id, laneQuery(lane, `${sinceOf(run)}-01`, monthSpan(deps.now().toISOString().slice(0, 7)).to))).length;
    }
  }
  return deps.store.updateRun(run.id, (r) => { r.span = span; });
}

type Opened = OpenedMail & { a: number };

/** Ask about some emails, a few to a question. `down` says why when nothing at all answered: keep the place and try later. */
async function readMails(deps: Deps, run: Run, reading: Opened[], doing: string, system: string): Promise<{ signals: Signal[]; usd: number; unread: number; asked: number; down: string | null }> {
  const batches: Opened[][] = [];
  for (let i = 0; i < reading.length; i += READ_BATCH) batches.push(reading.slice(i, i + READ_BATCH));
  let usd = 0;
  let unread = 0;
  let failed = 0;
  let lastError = '';
  let answered = 0;
  if (batches.length) await tell(deps, run.id, doing, 0, batches.length);
  const signals = (await pool(batches, ASK_AT_ONCE, async (batch) => {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const answer = await deps.ask('mail-review', system, readPrompt(batch), run.choice ?? SITE_MODEL);
        usd += answer.usd;
        const got = readReply(answer.text, batch);
        if (got) {
          await tell(deps, run.id, doing, ++answered, batches.length, got);
          return got;
        }
        lastError = 'its answers could not be read';
      } catch (err) {
        lastError = said(err);
      }
    }
    failed++;
    unread += batch.length;
    return [];
  })).flat();
  const down = batches.length > 0 && failed === batches.length ? lastError : null;
  if (down) console.warn('[mail-review] no answers:', down);
  return { signals, usd, unread, asked: batches.length, down };
}

/** As `stumble`, for a search: after enough tries it ends and says why. The review is not held up. */
const stumbleSearch = (deps: Deps, id: string, s: Search, why: string, usd = 0) =>
  deps.store.updateRun(id, (r) => {
    r.usd += usd;
    if (r.search?.id !== s.id) return;
    if (++r.search.failures >= GIVE_UP) endSearch(r, deps.now(), `Stopped: ${why}.`);
  });

/** One step of a search: work out what to ask Gmail, find the emails, read some, or write up. */
async function searchOn(deps: Deps, run: Run, s: Search, found: number): Promise<{ run: Run | null; found: number }> {
  const choice = run.choice ?? SITE_MODEL;
  const keep = (got: { signals?: Signal[]; findings?: Finding[] }, change: (r: Run, x: Search) => void) =>
    deps.store.keepSearch(run.id, s, got, (r, x) => { x.failures = 0; change(r, x); });
  if (run.capUsd > 0 && run.usd >= run.capUsd) {
    return { run: await keep({}, (r) => endSearch(r, deps.now(), `Stopped: the review has spent the $${r.capUsd.toFixed(2)} you allowed.`)), found };
  }

  if (!s.queries) {
    await tell(deps, run.id, `Working out how to look for “${s.words}”`);
    let text = '';
    let usd = 0;
    try {
      ({ text, usd } = await deps.ask('mail-review', SEARCH_SYSTEM, `Today is ${ownerTodayIso(deps.now())}. Find: ${s.words}`, choice));
    } catch (err) {
      return { run: await stumbleSearch(deps, run.id, s, `the model is not answering (${said(err)})`), found };
    }
    return { run: await keep({}, (r, x) => { x.queries = readQueries(text, s.words); r.usd += usd; r.calls++; }), found };
  }

  if (!s.hits) {
    await tell(deps, run.id, `Searching your older email for “${s.words}”`);
    const noted = new Set((await deps.store.loadSignals()).map((n) => n.id));
    const seen = new Set<string>();
    const had: string[] = [];
    const lists: { a: number; id: string }[][] = [];
    for (const [a, account] of run.accounts.entries()) {
      for (const q of s.queries) {
        const fresh: { a: number; id: string }[] = [];
        for (const id of await deps.mail.ids(account.id, olderQuery(q, sinceOf(run)))) {
          if (seen.has(id)) continue;
          seen.add(id);
          if (noted.has(id)) had.push(id);
          else fresh.push({ a, id });
        }
        lists.push(fresh);
      }
    }
    return { run: await keep({}, (_r, x) => { x.hits = pickEvenly(lists, SEARCH_READS); x.had = had.slice(0, 1000); x.matched = seen.size; }), found };
  }

  if (s.done < s.hits.length) {
    const some = s.hits.slice(s.done, s.done + BATCH);
    await tell(deps, run.id, `Opening ${some.length} older emails about “${s.words}”`);
    const opened = (await pool(some, OPEN_AT_ONCE, async (h) => {
      const m = await deps.mail.open(run.accounts[h.a].id, h.id);
      return m && { ...m, a: h.a };
    })).filter((m): m is Opened => !!m && !passOver(m));
    const got = await readMails(deps, run, opened, `Reading ${opened.length} older emails about “${s.words}”`, readSystemFor(s.words));
    if (got.down) return { run: await stumbleSearch(deps, run.id, s, `the model is not answering (${got.down})`, got.usd), found };
    return {
      run: await keep({ signals: got.signals }, (r, x) => {
        x.done += some.length;
        x.read += opened.length - got.unread;
        x.notes += got.signals.length;
        r.signals += got.signals.length;
        r.calls += got.asked;
        r.usd += got.usd;
      }),
      found,
    };
  }

  const mine = new Set([...s.had, ...s.hits.map((h) => h.id)]);
  const groups = groupAll((await deps.store.loadSignals()).filter((n) => mine.has(n.id))).slice(0, GROUPS_PER_QUESTION * SEARCH_QUESTIONS);
  const part = groups.slice(s.part * GROUPS_PER_QUESTION, (s.part + 1) * GROUPS_PER_QUESTION);
  if (!part.length) return { run: await keep({}, (r) => endSearch(r, deps.now())), found };
  await tell(deps, run.id, `Writing up what your older email says about “${s.words}”`);
  const known = knownWith(await deps.known(), await deps.store.loadFindings(), null);
  let list: Finding[] | null = null;
  let usd = 0;
  let why = 'its answer could not be read';
  try {
    const answer = await deps.ask('mail-review-findings', findSystemFor(s.words), findPrompt(part, known, [], ownerTodayIso(deps.now())), choice);
    usd = answer.usd;
    list = readFindings(answer.text, null, part, known);
  } catch (err) {
    why = said(err);
  }
  if (!list) return { run: await stumbleSearch(deps, run.id, s, `the model that writes the findings is not answering (${why})`, usd), found };
  const findings = list.map((f) => ({ ...f, search: s.words }));
  return {
    run: await keep({ findings }, (r, x) => { x.part++; x.found += findings.length; r.usd += usd; r.calls++; }),
    found: found + findings.length,
  };
}

async function readOn(deps: Deps, run: Run): Promise<Run | null> {
  const { a, lane, month, ids, done } = run.at;
  const account = run.accounts[a];
  // Stopped further back than it now goes: on to what is left.
  const tooOld = month < sinceOf(run);
  if (!ids && !tooOld) {
    await tell(deps, run.id, `Listing the email of ${monthName(month)}`);
    const { from, to } = monthSpan(month);
    const list = await deps.mail.ids(account.id, laneQuery(lane, from, to));
    return deps.store.updateRun(run.id, (r) => {
      if (r.phase !== 'reading' || r.at.a !== a || r.at.lane !== lane || r.at.month !== month) return false;
      r.at.ids = list;
      // Above nought only when he stopped part way through this month: on from there.
      r.at.done = Math.min(r.at.done, list.length);
    });
  }
  if (!ids || tooOld || done >= ids.length) {
    const next = nextMonth(run, deps.now());
    return deps.store.updateRun(run.id, (r) => {
      if (r.phase !== 'reading') return false;
      if (next) r.at = next;
      else {
        r.phase = 'finding';
        r.find = { theme: 0, part: 0 };
        r.readAll = true;
        r.at.ids = null;
      }
    });
  }

  if (lane === 'marketing') {
    const some = ids.slice(done, done + MARKETING_BATCH);
    await tell(deps, run.id, `Counting who sends the marketing, ${monthName(month)}`);
    const senders = await pool(some, OPEN_AT_ONCE, (id) => deps.mail.sender(account.id, id));
    return deps.store.keepBatch(run.id, run.at, { signals: [], brands: senders.filter((s) => s !== null) }, (r) => {
      r.marketingSeen += some.length;
      r.at.done += some.length;
    });
  }

  if (run.capUsd > 0 && run.usd >= run.capUsd) {
    return deps.store.updateRun(run.id, (r) => { r.paused = true; r.stopped = `It has spent the $${r.capUsd.toFixed(2)} you allowed.`; });
  }

  if (doneSoFar(run) - (run.wroteAt ?? 0) >= WRITE_EVERY) {
    return deps.store.updateRun(run.id, (r) => {
      if (r.phase !== 'reading') return false;
      r.phase = 'finding';
      r.interim = true;
      r.find = { theme: 0, part: 0 };
    });
  }

  const some = ids.slice(done, done + BATCH);
  await tell(deps, run.id, `Opening ${some.length} emails from ${monthName(month)}`);
  const opened = (await pool(some, OPEN_AT_ONCE, (id) => deps.mail.open(account.id, id))).filter((m): m is OpenedMail => m !== null);
  const reading: (OpenedMail & { a: number })[] = [];
  const brands: { domain: string; name: string }[] = [];
  for (const m of opened) {
    const why = passOver(m);
    if (!why) reading.push({ ...m, a });
    else if (why === 'marketing') brands.push({ domain: senderDomain(m.from), name: senderName(m.from) });
  }
  const got = await readMails(deps, run, reading, `Reading ${reading.length} emails from ${monthName(month)}`, READ_SYSTEM);
  if (got.down) return stumble(deps, run.id, `The model that reads the emails is not answering (${got.down}).`, got.usd);
  const { signals, unread, usd, asked } = got;
  return deps.store.keepBatch(run.id, run.at, { signals, brands }, (r) => {
    r.failures = 0;
    r.at.done += some.length;
    r.read += reading.length - unread;
    r.passed += some.length - reading.length;
    r.unread += unread;
    r.signals += signals.length;
    r.calls += asked;
    r.usd += usd;
    notePace(r, deps.now());
  });
}

async function findOn(deps: Deps, run: Run, found: number): Promise<{ run: Run | null; found: number }> {
  const { theme, part } = run.find;
  const t = THEMES[theme];
  if (!t) {
    return {
      run: await deps.store.updateRun(run.id, (r) => {
        if (r.phase !== 'finding' || r.find.theme !== theme) return false;
        r.phase = r.interim ? 'reading' : 'ready';
        r.interim = false;
        r.wroteAt = doneSoFar(r);
      }),
      found,
    };
  }
  // Each part takes the first of what is still due, and marks it written.
  const due = dueGroups(await deps.store.loadSignals(), t.id, await deps.store.loadWritten(), !!run.interim);
  const mine = due.slice(0, GROUPS_PER_QUESTION);
  const onward = (r: Run) => {
    r.find = due.length > mine.length ? { theme, part: part + 1 } : { theme: theme + 1, part: 0 };
    r.failures = 0;
  };
  if (!mine.length) return { run: await deps.store.keepFindings(run.id, run.find, [], {}, onward), found };
  await tell(deps, run.id, `Writing up ${t.label.toLowerCase()}, ${due.length} ${due.length === 1 ? 'subject' : 'subjects'} to go`);
  const known = knownWith(await deps.known(), await deps.store.loadFindings(), t.id);
  const brands = t.id === 'shopping' || t.id === 'taste'
    ? Object.values(await deps.store.loadBrands()).sort((x, y) => y.n - x.n).slice(0, 40).map((b) => `${b.name} (${b.n})`)
    : [];
  let list: Finding[] | null = null;
  let usd = 0;
  let why = 'its answer could not be read';
  try {
    const answer = await deps.ask('mail-review-findings', FIND_SYSTEM, findPrompt(mine, known, brands, ownerTodayIso(deps.now())), run.choice ?? SITE_MODEL);
    usd = answer.usd;
    list = readFindings(answer.text, t.id, mine, known);
  } catch (err) {
    why = said(err);
  }
  if (!list) {
    console.warn('[mail-review] no findings:', why);
    return { run: await stumble(deps, run.id, `The model that writes the findings is not answering (${why}).`, usd), found };
  }
  const kept = list;
  return {
    run: await deps.store.keepFindings(run.id, run.find, kept, Object.fromEntries(mine.map((g) => [g.key, g.emails])), (r) => { r.usd += usd; r.calls++; onward(r); }),
    found: found + kept.length,
  };
}
