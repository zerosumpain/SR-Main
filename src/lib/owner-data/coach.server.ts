// The coach and the goals, for chat. SR-Health decides everything here
// (`src/lib/health/coach/rules.ts` and `goals/` there); this lays its answer out
// as text with the studies behind it, and carries what the owner says back.
//
// The model must not become a second coach. So the text says which parts are
// settled, every reason arrives with the study it rests on already linked, and
// nothing here can lift a red flag: only the page does that.

import { ExtractedAppError, getFromExtracted, postToExtracted } from '$lib/server/extracted-app';

const TIMEOUT = { timeoutMs: 15_000 };

interface Study { id: string; title: string; means: string; careful: string; who: string; strength: string; source: string; url: string }
interface Fact { label: string; value: string }
interface Judged { activityId: string; name: string; day: string; asked: string | null; did: string; word: string; tone: string; line: string; evidence: string | null }
interface Option { label: string; line: string; figures: Fact[]; evidence: string | null }
interface WeightLift { id: string; name: string; sets: string; how: string; kg: number | null; each: boolean; rest: string; last: string | null; next: string; swap: WeightLift | null }
export interface CoachProfile { kit: string; strengthDays: number[]; avoid: string[]; careful: boolean; cleared: string | null; weights: boolean; gym: string | null }
export interface CoachAnswer {
  brief: {
    day: string;
    checked: boolean;
    goal: string | null;
    call: { kind: string; word: string; line: string; figures: Fact[] };
    reasons: Array<{ text: string; evidence: string | null }>;
    options: Option[];
    strength: { title: string; minutes: number; how: string; lifts: Array<{ name: string; sets: string; how: string }> } | null;
    /** Null while he has been told to stop. */
    weights: { on: boolean; where: string | null; when: string; session: { title: string; minutes: number; how: string; lifts: WeightLift[] }; why: Array<{ text: string; evidence: string | null }>; progress: Array<{ name: string; from: string; to: string; change: string; times: number }> } | null;
    watch: string[];
    week: Array<{ name: string; what: string; state: string; strength: boolean }>;
    verdict: {
      headline: { word: string; tone: string; line: string; evidence: string | null; about: string } | null;
      track: { goal: string; now: string; target: string; heading: string | null; share: number | null; word: string; tone: string; line: string; evidence: string | null } | null;
      outings: Judged[];
      skipped: { count: number; tone: string; line: string; evidence: string | null } | null;
      changes: Array<{ day: string; was: string; now: string; why: string; evidence: string | null }>;
      quiet: number | null;
    };
    history: { title: string; figures: Fact[]; points: Array<{ text: string; evidence: string | null }>; builds: Array<{ label: string; weeks: number; km: number; going: boolean }> } | null;
    review: { span: string; focus: { title: string; line: string; evidence: string | null }; findings: Array<{ title: string; value: string; line: string; tone: string; evidence: string | null }> };
    asks: Array<{ id: string; line: string; activityId: string | null }>;
    advice: string;
  };
  profile: CoachProfile | null;
  blind: boolean;
  evidence?: Record<string, Study>;
}

const figures = (f: Fact[]) => f.map((x) => `${x.label} ${x.value}`).join(', ');

const liftText = (l: WeightLift) => `${l.name} (id ${l.id}), ${l.sets}${l.kg === null ? '' : ` at ${l.kg} kg${l.each ? ' in each hand' : ''}`}, resting ${l.rest}. ${l.how}${l.last ? ` Last time ${l.last}.` : ''} ${l.next}`;

/** The coach's answer as text. PURE. */
export function renderCoach({ brief: b, blind, evidence = {} }: CoachAnswer): string {
  const used = new Set<string>();
  const cite = (id: string | null) => (id && evidence[id] ? (used.add(id), ` [${id}]`) : '');
  const v = b.verdict;
  const out: string[] = [];
  if (v.headline) out.push(`The verdict on what he has done (${v.headline.tone}), ${v.headline.about}: ${v.headline.word.toUpperCase()}. ${v.headline.line}${cite(v.headline.evidence)}`);
  if (v.track) out.push(`Against the target, ${v.track.goal} (${v.track.tone}): now ${v.track.now}${v.track.heading ? `, heading for ${v.track.heading}` : ''}. ${v.track.line}${cite(v.track.evidence)}`);
  if (v.outings.length) out.push('Each outing beside what was asked for:', ...v.outings.map((o) => `  - ${o.day}, ${o.name}, ${o.did}. Asked for: ${o.asked ?? 'no goal to hold it to'}. ${o.word} (${o.tone}). ${o.line}${cite(o.evidence)}`));
  if (v.skipped) out.push(`Missed (${v.skipped.tone}): ${v.skipped.line}${cite(v.skipped.evidence)}`);
  if (v.changes.length) out.push('What the plan has changed because of it:', ...v.changes.map((c) => `  - ${c.day}: was ${c.was}, now ${c.now}. ${c.why}${cite(c.evidence)}`));
  out.push(`Today, ${b.day}: ${b.call.word.toUpperCase()}. ${b.call.line}${b.call.figures.length ? ` (${figures(b.call.figures)})` : ''}`);
  out.push(b.goal ? `The week is written for: ${b.goal}.` : 'No goal is set, so it is a plain week.');
  if (blind) out.push('His check-ins could not be read, so this is from the readings alone. Say so.');
  else if (!b.checked) out.push('He has not said how he feels today. If he does, pass it on with health_coach_log: it can change this.');
  out.push('Why:', ...b.reasons.map((r) => `  - ${r.text}${cite(r.evidence)}`));
  if (b.options.length) out.push('What he may change it to:', ...b.options.map((o) => `  - ${o.label}: ${o.line}${o.figures.length ? ` (${figures(o.figures)})` : ''}${cite(o.evidence)}`));
  if (b.strength && !b.weights?.on) out.push(`${b.strength.title}, ${b.strength.minutes} minutes. ${b.strength.how}`, ...b.strength.lifts.map((l) => `  - ${l.name}, ${l.sets}: ${l.how}`));
  if (b.weights) {
    const w = b.weights, s = w.session;
    out.push(w.on ? `His weights routine${w.where ? `, at ${w.where}` : ''}. When: ${w.when}` : 'A weights routine he could have. He has NOT asked for it, so leave it out unless he asks about lifting; health_coach_weights turns it on.');
    out.push(`${s.title}, ${s.minutes} minutes. ${s.how}`, ...s.lifts.map((l) => `  - ${liftText(l)}${l.swap ? ` Or: ${liftText(l.swap)}` : ''}`));
    out.push('Why it is built like that:', ...w.why.map((r) => `  - ${r.text}${cite(r.evidence)}`));
    if (w.progress.length) out.push(`His lifts so far: ${w.progress.map((p) => `${p.name} ${p.from} to ${p.to} over ${p.times} sessions`).join('; ')}.`);
  }
  if (b.watch.length) out.push('While he is out:', ...b.watch.map((w) => `  - ${w}`));
  out.push('The week:', ...b.week.map((d) => `  ${d.name}: ${d.what}${d.strength ? ', and strength' : ''} (${d.state})`));
  out.push(`Looking back, ${b.review.span}. The one thing to work on: ${b.review.focus.title}. ${b.review.focus.line}${cite(b.review.focus.evidence)}`, ...b.review.findings.map((f) => `  - ${f.title}: ${f.value}. ${f.line}${f.tone === 'warn' ? ' [needs attention]' : ''}${cite(f.evidence)}`));
  if (b.history) {
    const h = b.history;
    out.push(`All his running: ${h.title}. ${figures(h.figures)}.`);
    if (h.builds.length) out.push(`Each time he has built up: ${h.builds.map((x) => `${x.label}, ${x.weeks} weeks and ${x.km} km${x.going ? ', still going' : ''}`).join('; ')}.`);
    out.push(...h.points.map((r) => `  - ${r.text}${cite(r.evidence)}`));
  }
  if (b.asks.length) out.push('It would like to know:', ...b.asks.map((a) => `  - ${a.line}${a.activityId ? ` (activityId ${a.activityId})` : ''}`));
  if (used.size) out.push('The studies, each checked against its published abstract:', ...[...used].map((id) => { const s = evidence[id]; return `  [${id}] ${s.title}. ${s.means} But: ${s.careful} ${s.who}. ${s.strength} evidence. ${s.source}: ${s.url}`; }));
  out.push(b.advice);
  return out.join('\n');
}

/** SR-Health's own words for a refusal, which are written for him. */
function refusal(err: unknown): never {
  throw err instanceof ExtractedAppError && err.detail ? new Error(err.detail) : err;
}

export async function coachTool(): Promise<string> {
  return renderCoach(await getFromExtracted<CoachAnswer>('health', '/api/health/coach', TIMEOUT));
}

const LOGGED = ['kind', 'activityId', 'day', 'energy', 'legs', 'pain', 'place', 'limp', 'ill', 'effort', 'minutes', 'note', 'lifts'] as const;

export async function coachLogTool(args: Record<string, unknown>): Promise<string> {
  const body: Record<string, unknown> = Object.fromEntries(LOGGED.flatMap((k) => (args[k] === undefined ? [] : [[k, args[k]]])));
  body.kind ??= 'morning';
  if (args.danger_sign === true) body.flag = true;
  await postToExtracted('health', '/api/health/coach/log', body, TIMEOUT).catch(refusal);
  return `Noted.\n${await coachTool()}`;
}

/** The settings are saved whole, so what he has already said is read first and sent back with it. */
export async function coachWeightsTool(args: Record<string, unknown>): Promise<string> {
  const { profile } = await getFromExtracted<CoachAnswer>('health', '/api/health/coach', TIMEOUT);
  const had: CoachProfile = profile ?? { kit: 'none', strengthDays: [], avoid: [], careful: false, cleared: null, weights: false, gym: null };
  const on = args.on !== false;
  const kit = args.kit === 'gym' || args.kit === 'dumbbells' ? args.kit : on && had.kit !== 'dumbbells' ? 'gym' : had.kit;
  const gym = typeof args.where === 'string' && args.where.trim() ? args.where.trim() : had.gym;
  await postToExtracted('health', '/api/health/coach/profile', { ...had, kit, gym, weights: on }, TIMEOUT).catch(refusal);
  return `${on ? 'His weights routine is on.' : 'Back to the short strength session.'}\n${await coachTool()}`;
}

interface GoalCard { name: string; leads: boolean; figure: Array<[string, string]>; word: string; line: string; facts: Array<{ value: string; note: string }>; dueWords: string; target: string; come: number | null; last: { name: string; day: string; word: string; line: string } | null }
interface GoalSpec { metric: string; metres: number | null; sport: string; target: number; due: string }
export interface GoalsAnswer {
  today: string;
  goals: GoalCard[];
  done: Array<{ name: string }>;
  races: Array<{ name: string; figure: string; line: string }>;
  offers: Array<{ weeks: number; all: Array<{ name: string; figure: string; line: string; spec: GoalSpec }> }>;
  aims: Array<{ metric: string; metres: number | null; name: string; nowWords: string | null }>;
}
type Tried = { ok: true; card: GoalCard } | { ok: false; error: string; due: string | null; dueWords: string | null; target: number | null; targetWords: string | null };

const cardText = (g: GoalCard): string[] => [
  `${g.name}, by ${g.dueWords}${g.leads ? ' (this one writes the week)' : ''}: ${g.word}. ${g.figure.map((p) => p.join('')).join(' ')} ${g.line}${g.come === null ? '' : ` ${Math.round(g.come * 100)}% of the way.`}`,
  ...g.facts.map((f) => `  - ${f.value} ${f.note}`),
  ...(g.last ? [`  - The latest outing, ${g.last.name} on ${g.last.day}: ${g.last.word}. ${g.last.line}`] : []),
];

/** The goals as text. PURE. */
export function renderGoals(s: GoalsAnswer): string {
  const out = [`Goals on ${s.today}: ${s.goals.length || 'none set'}.`, ...s.goals.flatMap(cardText)];
  if (s.done.length) out.push(`Done: ${s.done.map((d) => d.name).join('; ')}.`);
  if (s.races.length) out.push('What his running says he could race today:', ...s.races.map((r) => `  - ${r.name}: ${r.figure}. ${r.line}`));
  for (const o of s.offers) if (o.all.length) out.push(`Within reach in ${o.weeks} weeks:`, ...o.all.map((x) => `  - ${x.name}: ${x.figure}. ${x.line} (metric ${x.spec.metric}${x.spec.metres ? `, metres ${x.spec.metres}` : ''}, target ${Math.round(x.spec.target * 100) / 100}, due ${x.spec.due})`));
  out.push(`Where he stands: ${s.aims.map((a) => `${a.name} ${a.nowWords ?? 'no readings'}`).join('; ')}.`);
  return out.join('\n');
}

export async function goalsTool(): Promise<string> {
  return renderGoals(await getFromExtracted<GoalsAnswer>('health', '/api/health/goals/summary', TIMEOUT));
}

const SPEC = ['metric', 'metres', 'sport', 'target', 'due', 'days', 'long', 'most'] as const;
const specOf = (args: Record<string, unknown>) => Object.fromEntries(SPEC.flatMap((k) => (args[k] === undefined ? [] : [[k, args[k]]])));

const triedText = (t: Tried): string =>
  t.ok
    ? ['It would be let through. Nothing is saved yet.', ...cardText(t.card)].join('\n')
    : [`It would be turned down: ${t.error}`, ...(t.due ? [`Keep the target and give it until ${t.dueWords} (due ${t.due}).`] : []), ...(t.target !== null ? [`Or keep the day and aim for ${t.targetWords} (target ${t.target}).`] : [])].join('\n');

export async function goalCheckTool(args: Record<string, unknown>): Promise<string> {
  return triedText(await postToExtracted<Tried>('health', '/api/health/goals/try', specOf(args), TIMEOUT).catch(refusal));
}

/** Tried first, so what comes back from a refusal is what would do and not only a no. */
export async function goalSetTool(args: Record<string, unknown>): Promise<string> {
  const spec = specOf(args);
  const tried = await postToExtracted<Tried>('health', '/api/health/goals/try', spec, TIMEOUT).catch(refusal);
  if (!tried.ok) throw new Error(`Not set. ${triedText(tried)}`);
  await postToExtracted('health', '/api/health/goals', spec, TIMEOUT).catch(refusal);
  return ['Set.', ...cardText(tried.card)].join('\n');
}
