// Reads everything with a limit, for the Quotas menu on jkai's bar. Each source
// answers for itself: one that is slow or down is named as missing, and what was
// last known of it is shown. Nothing here asks a model or spends anything.
import { readFile, statfs } from 'node:fs/promises';
import { cpus, loadavg } from 'node:os';
import { eq, sql } from 'drizzle-orm';
import { spendOverDays, spendToday } from '$lib/costs/ledger.server';
import { loadTracker } from '$lib/daydream/pace.server';
import { db } from '$lib/db';
import { workflowRuns } from '$lib/db/schema';
import { cachedBraveSearches, refreshBraveSearches } from '$lib/deepdive/brave-usage';
import { BRAVE_FREE_SEARCHES } from '$lib/deepdive/search-choice';
import { tavilyAccountUsage } from '$lib/deepdive/tavily-usage';
import { HOST_TILES, THRESHOLDS, type HostVitals } from '$lib/estate/hosts';
import { readVitals } from '$lib/estate/vitals.server';
import { runningJobsByConversation } from '$lib/jkai/chat/activity';
import { getElevenLabsKey } from '$lib/jkai/media/elevenlabs-key';
import { toneOf, type Quota, type QuotaGroup, type QuotaRow, type Quotas } from '$lib/jkai/quotas';
import { OPENCODE_GO_WINDOW_LABEL } from '$lib/llm/opencode-go-meter';
import { getCodexUsage } from '$lib/server/models/codex-usage';
import { getOpencodeGoUsage } from '$lib/server/models/opencode-go-usage';
import { getOpenRouterCredits } from '$lib/server/models/openrouter-credits';
import { formatGbp } from '$lib/utils/cost-format';
import { quick } from './brain-outside.server';

type Machine = Pick<HostVitals, 'cpus' | 'load' | 'mem' | 'disk'>;

/** What each source said. Null: it did not answer. */
export interface Readings {
  chatgpt: Awaited<ReturnType<typeof getCodexUsage>>;
  /** jkai's own part of the ChatGPT week. `chatgpt` null inside: its looks run on another model. */
  own: Pick<Awaited<ReturnType<typeof loadTracker>>, 'chatgpt'> | null;
  go: Awaited<ReturnType<typeof getOpencodeGoUsage>> | null;
  credit: { remainingUsd: number } | null;
  spent: { todayUsd: number; weekUsd: number } | null;
  brave: { used: number } | null;
  tavily: { used: number; limit: number | null } | null;
  /** `none`: no key, or one that may not read the account. */
  voice: { used: number; limit: number; resetAt: number | null } | 'none' | null;
  machines: { name: string; at: Machine | null }[];
  work: { conversations: number; workflows: number } | null;
}

const count = (n: number) => Math.round(n).toLocaleString('en-GB');
const many = (n: number, one: string) => `${count(n)} ${one}${n === 1 ? '' : 's'}`;

function percent(name: string, used: number, more: Partial<Quota> = {}): Quota {
  return { name, used, left: `${Math.max(0, Math.round(100 - used))}% left`, tone: toneOf(used), ...more };
}

function windowName(seconds: number): string {
  if (seconds >= 6 * 86_400) return 'week';
  return seconds >= 86_400 ? 'day' : many(Math.round(seconds / 3_600), 'hour');
}

/** So many of a monthly number, or how far over it. */
function monthly(name: string, used: number, limit: number, resetAt: number | null, over: string): Quota {
  const gone = (used / limit) * 100;
  return {
    name, used: Math.min(100, gone), tone: toneOf(gone), resetAt,
    left: used > limit ? `${count(used - limit)} over the ${count(limit)}` : `${count(limit - used)} of ${count(limit)} left`,
    note: used >= limit ? over : null,
  };
}

const gb = (n: number) => `${n >= 10 ? Math.round(n) : n.toFixed(1)} GB free`;

function machine(name: string, m: Machine): QuotaRow {
  const parts: Quota[] = [];
  if (m.disk?.usedPct != null) parts.push({ name: 'Disk', used: m.disk.usedPct, left: gb(m.disk.freeGb), tone: toneOf(m.disk.usedPct, THRESHOLDS.diskPct) });
  if (m.mem) parts.push({ name: 'Memory', used: m.mem.usedPct, left: gb(m.mem.availableMb / 1024), tone: toneOf(m.mem.usedPct, THRESHOLDS.memPct) });
  // Five minutes, not one: a build passes. Every core busy is full, and only a queue twice that long is trouble.
  const load = m.load?.[1];
  if (load != null && m.cpus > 0) {
    const busy = (load / m.cpus) * 100;
    parts.push({ name: 'Processor', used: Math.min(100, busy), left: `${Math.min(100, Math.round(busy))}% busy`, tone: busy >= THRESHOLDS.loadPerCpu * 100 ? 'watch' : 'ok' });
  }
  return { name, used: null, left: '', tone: 'ok', parts };
}

/** The first of next month, UTC, when Brave's free searches are counted afresh. */
const nextMonth = (now: number) => Date.UTC(new Date(now).getUTCFullYear(), new Date(now).getUTCMonth() + 1, 1);

export function quotasFrom(r: Readings, now: number): Quotas {
  const missing: string[] = [];
  const got = <T>(value: T | null, name: string): T | null => (value === null && missing.push(name), value);

  const thinking: QuotaRow[] = [];
  const chatgpt = got(r.chatgpt, 'ChatGPT’s allowance');
  for (const w of chatgpt?.windows ?? []) thinking.push(percent(`ChatGPT’s ${windowName(w.windowSeconds)}`, w.usedPercent, { resetAt: w.resetAt }));
  const own = got(r.own, 'jkai’s own share')?.chatgpt;
  // With no answer from ChatGPT its share is not nought, only not known. It is meant
  // to use its day up, so that is never something to watch.
  if (own?.week) thinking.push(percent('jkai’s own looks today', (own.today.ours / own.today.cap) * 100, { tone: 'ok', note: own.stopped ? `Resting: ${own.stopped}` : `It may use ${own.today.cap}% of the week in a day` }));
  const go = got(r.go, 'OpenCode Go');
  if (go?.configured && !go.usage) missing.push('OpenCode Go');
  for (const w of go?.usage?.windows ?? []) thinking.push(percent(`OpenCode Go’s ${OPENCODE_GO_WINDOW_LABEL[w.id].toLowerCase()}`, w.usedPercent, { resetAt: w.resetAt, ...(w.limitReached ? { tone: 'out' as const } : {}) }));

  const money: QuotaRow[] = [];
  const credit = got(r.credit, 'OpenRouter’s credit');
  const spent = got(r.spent, 'what was spent');
  if (credit) {
    const days = spent && spent.weekUsd > 0 ? credit.remainingUsd / (spent.weekUsd / 7) : null;
    money.push({
      name: 'OpenRouter credit', used: null, left: `${formatGbp(Math.max(0, credit.remainingUsd))} left`,
      tone: credit.remainingUsd <= 0 ? 'out' : days !== null && days < 7 ? 'watch' : 'ok',
      note: days === null ? null : days > 365 ? 'More than a year at this week’s pace' : `About ${many(Math.floor(days), 'day')} at this week’s pace`,
    });
  }
  if (spent) money.push({ name: 'Spent on models', used: null, left: `${formatGbp(spent.todayUsd)} today`, tone: 'ok', note: `${formatGbp(spent.weekUsd)} in the last 7 days` });

  const searches: QuotaRow[] = [];
  const brave = got(r.brave, 'Brave');
  if (brave) searches.push(monthly('Brave’s free searches', brave.used, BRAVE_FREE_SEARCHES, nextMonth(now), 'Extra ones cost money'));
  const tavily = got(r.tavily, 'Tavily');
  if (tavily?.limit) searches.push(monthly('Tavily’s free searches', tavily.used, tavily.limit, null, 'Extra ones cost money, so Brave is asked first'));
  const voice = got(r.voice, 'ElevenLabs');
  if (voice && voice !== 'none') searches.push(monthly('Letters read aloud', voice.used, voice.limit, voice.resetAt, 'No more until it starts again'));

  const machines = r.machines.flatMap((m) => {
    const at = got(m.at, m.name);
    return at ? [machine(m.name, at)] : [];
  });

  const work = got(r.work, 'what is running');
  const on = work ? [work.conversations && `${many(work.conversations, 'conversation')} being answered`, work.workflows && `${many(work.workflows, 'workflow')} running`].filter(Boolean) : [];

  const groups: QuotaGroup[] = [
    { name: 'Thinking', href: '/admin/ops/costs', rows: thinking },
    { name: 'Money', href: '/admin/ops/costs', rows: money },
    { name: 'Searches and voice', href: '/admin/ops/tavily', rows: searches },
    { name: 'Machines', href: '/admin/estate', rows: machines },
    { name: 'At work now', href: '/jkai/factory', rows: work ? [{ name: on.join(', ') || 'Nothing just now', used: null, left: '', tone: 'ok' }] : [] },
  ];
  return {
    at: now,
    left: chatgpt?.windows.length ? Math.round(Math.min(...chatgpt.windows.map((w) => 100 - w.usedPercent))) : null,
    groups: groups.filter((g) => g.rows.length),
    missing: [...new Set(missing)],
  };
}

/** This machine, in the shape the other two report. */
async function here(): Promise<Machine> {
  const [disk, info] = await Promise.all([statfs('/'), readFile('/proc/meminfo', 'utf8')]);
  const kb = (key: string) => Number(new RegExp(`^${key}:\\s+(\\d+)`, 'm').exec(info)?.[1] ?? NaN);
  const [total, available] = [kb('MemTotal'), kb('MemAvailable')];
  const size = 1024 ** 3;
  const used = disk.blocks - disk.bfree;
  return {
    cpus: cpus().length,
    load: loadavg(),
    mem: total > 0 && available >= 0 ? { totalMb: total / 1024, availableMb: available / 1024, usedPct: Math.round((1 - available / total) * 100) } : null,
    // As `df` counts it: what is kept back for root is neither used nor free.
    disk: { mount: '/', totalGb: (disk.blocks * disk.bsize) / size, freeGb: (disk.bavail * disk.bsize) / size, usedPct: Math.ceil((used / (used + disk.bavail)) * 100) },
  };
}

async function readVoice(): Promise<Exclude<Readings['voice'], null>> {
  const key = await getElevenLabsKey();
  if (!key) return 'none';
  const res = await fetch('https://api.elevenlabs.io/v1/user/subscription', { headers: { 'xi-api-key': key }, signal: AbortSignal.timeout(6_000) });
  // A key made for speech only may not read the account, and is still a good key.
  if (res.status === 401 || res.status === 403) return 'none';
  if (!res.ok) throw new Error(`ElevenLabs answered ${res.status}`);
  const s = (await res.json()) as { character_count?: unknown; character_limit?: unknown; next_character_count_reset_unix?: unknown };
  if (typeof s.character_count !== 'number' || typeof s.character_limit !== 'number' || s.character_limit <= 0) return 'none';
  return { used: s.character_count, limit: s.character_limit, resetAt: typeof s.next_character_count_reset_unix === 'number' ? s.next_character_count_reset_unix * 1_000 : null };
}

const WAIT_MS = 2_500;
const MINUTE = 60_000;
const read = {
  chatgpt: quick(getCodexUsage, WAIT_MS, 15_000),
  own: quick(loadTracker, WAIT_MS, MINUTE),
  go: quick(getOpencodeGoUsage, WAIT_MS, 15_000),
  credit: quick(getOpenRouterCredits, WAIT_MS, 15_000),
  spent: quick(async () => {
    const [today, week] = await Promise.all([spendToday(), spendOverDays(7)]);
    return { todayUsd: today.costUsd, weekUsd: week.costUsd };
  }, WAIT_MS, MINUTE),
  brave: quick(async () => {
    await refreshBraveSearches();
    const used = cachedBraveSearches();
    return used === null ? null : { used };
  }, WAIT_MS, 15_000),
  tavily: quick(() => tavilyAccountUsage(), WAIT_MS, 15_000),
  voice: quick(readVoice, WAIT_MS, 10 * MINUTE),
  work: quick(async () => {
    const [conversations, [runs]] = await Promise.all([
      runningJobsByConversation(),
      db.select({ n: sql<number>`count(*)::int` }).from(workflowRuns).where(eq(workflowRuns.status, 'running')),
    ]);
    return { conversations: conversations.size, workflows: runs?.n ?? 0 };
  }, WAIT_MS, 5_000),
};
const machines = [
  { name: 'This site’s server', read: quick(here, WAIT_MS, 5_000) },
  ...HOST_TILES.map((h) => ({ name: h.label, read: quick(() => readVitals(h.vitalsUrl), WAIT_MS, 10_000) })),
];

export async function loadQuotas(now = Date.now()): Promise<Quotas> {
  const [chatgpt, own, go, credit, spent, brave, tavily, voice, work, ...boxes] = await Promise.all([
    read.chatgpt(), read.own(), read.go(), read.credit(), read.spent(), read.brave(), read.tavily(), read.voice(), read.work(),
    ...machines.map(async (m) => ({ name: m.name, at: await m.read() })),
  ]);
  return quotasFrom({ chatgpt, own, go, credit, spent, brave, tavily, voice, work, machines: boxes }, now);
}
