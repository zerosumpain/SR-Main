// src/lib/brain/plans.ts
//
// What a plan may hold, when it may start, and what a yes to it covers. PURE: the
// registry is handed in (`find`), and `plans.server.ts` keeps the rows.
//
// Permission is for an exact thing. A step names its tool and its arguments, or
// tight limits every argument must sit inside, or says its words are written
// when it gets there and then stops for him. Never a list of tool names.

import { createHash } from 'node:crypto';
import { dropEmptyOptionalArguments, validateArguments } from '$lib/jkai/grounding/schema';
import { EVENT_CATALOGUE, canonicalEventType, isKnownEventType } from '$lib/events/catalogue';
import { normaliseFilter, type FilterClause } from '$lib/events/filter';
import { callTier } from '$lib/tools/declared-tier';
import { canonical, principalArgsHash } from '$lib/tools/principal-intake';
import { isCustomTool } from '$lib/tools/custom-tools-enabled';
import type { ToolDefinition } from '$lib/tools/registry-internal';
import type { ToolTier } from '$lib/tools/invoke-contract';
import { canProve } from './proof';
import { NOTHING, EVERYTHING, holdsOf, joined, reachesOut, type Holds } from './reads';
import { neverInAPlan, seriousOf } from './serious';
import { hasUndo } from './undo';
import type { Limits, Serious, Standing, StepKind } from './types';

type Args = Record<string, unknown>;

export const MAX_STEPS = 12;
export const MAX_USES = 10;
/** A read or a thought that fails is tried this often in all. */
export const READ_TRIES = 3;
/** An offer nobody answers goes quiet after this long. It is never approved by it. */
export const OFFER_DAYS = 14;
/** Two of an ambition's standing acts taken back turns it off. */
const UNDONE_TOO_OFTEN = 2;
const MAX_COMBINATIONS = 64;

export interface WaitFor {
  type: string;
  match?: FilterClause[];
  /** The latest it waits. */
  by: string;
}

export interface OfferStep {
  kind: StepKind;
  title: string;
  detail?: string;
  tool?: string;
  args?: Args;
  limits?: Limits;
  maxUses?: number;
  runAfter?: string;
  waitFor?: WaitFor;
  question?: string;
  /** An act whose words are written when it comes up. It stops then and shows them. */
  later?: boolean;
}

export interface Origin {
  thread?: string;
  note?: string;
  look?: string;
}

export interface OfferPlan {
  ambitionId?: string;
  origin: Origin;
  title: string;
  why: string;
  steps: OfferStep[];
  checked?: string[];
  touches?: string[];
  /** He asked for it, in a chat he is in. Set by code, never by a model alone. */
  asked?: true;
  replaces?: string;
}

export interface Approval {
  by: 'session' | 'device' | 'chat' | 'standing';
  thread?: string;
  proof?: unknown;
}

/** A step as it is kept, after it has been checked. */
export interface Prepared {
  kind: StepKind;
  title: string;
  detail: string | null;
  tool: string | null;
  args: Args | null;
  argsHash: string | null;
  limits: Limits | null;
  serious: Serious | null;
  later: boolean;
  maxUses: number;
  runAfter: string | null;
  waitFor: WaitFor | null;
  /** The highest its call can be, as he will be approving it. */
  tier: ToolTier | null;
}

export type Find = (tool: string) => ToolDefinition | undefined;

export type Checked = { ok: true; title: string; why: string; checked: string[]; touches: string[]; steps: Prepared[] } | { ok: false; error: string };

const EFFECTS = ['read', 'mutate', 'destructive'] as const;
const CONFIRMS = ['never', 'light', 'always'] as const;

/** Whether `now` asks for no more than `was`: a tool that has since got more dangerous comes back for a yes. */
export const noHigher = (now: ToolTier, was: Pick<ToolTier, 'effect' | 'confirm'>): boolean =>
  EFFECTS.indexOf(now.effect) <= EFFECTS.indexOf(was.effect) && CONFIRMS.indexOf(now.confirm) <= CONFIRMS.indexOf(was.confirm);

const highest = (tiers: ToolTier[]): ToolTier =>
  tiers.reduce((a, b) => ({
    ...a,
    effect: EFFECTS.indexOf(b.effect) > EFFECTS.indexOf(a.effect) ? b.effect : a.effect,
    confirm: CONFIRMS.indexOf(b.confirm) > CONFIRMS.indexOf(a.confirm) ? b.confirm : a.confirm,
  }));

// ── Limits ──────────────────────────────────────────────────────────────────

type Rule = Limits[string];
const primitive = (v: unknown): v is string | number | boolean => ['string', 'number', 'boolean'].includes(typeof v);

/** Whether a rule says one thing plainly. It is written by a model, and what it says is what he reads. */
function plainRule(rule: unknown): rule is Rule {
  if (!rule || typeof rule !== 'object' || Array.isArray(rule)) return false;
  const r = rule as Record<string, unknown>;
  const keys = Object.keys(r);
  if (!keys.length || keys.some((k) => !['is', 'in', 'max', 'starts', 'any'].includes(k))) return false;
  if ('any' in r) return r.any === true && keys.length === 1;
  return (
    (!('is' in r) || primitive(r.is)) &&
    (!('in' in r) || (Array.isArray(r.in) && r.in.length > 0 && r.in.every((v) => typeof v === 'string' || typeof v === 'number'))) &&
    (!('max' in r) || (typeof r.max === 'number' && Number.isFinite(r.max))) &&
    (!('starts' in r) || (typeof r.starts === 'string' && !!r.starts.trim()))
  );
}

function fits(value: unknown, rule: Rule): boolean {
  if (rule.any) return true;
  if (Array.isArray(value)) return value.length > 0 && value.every((v) => fits(v, rule));
  if (!primitive(value)) return false;
  const tests = [
    ...(rule.is !== undefined ? [value === rule.is] : []),
    ...(rule.in !== undefined ? [rule.in.includes(value as string | number)] : []),
    ...(rule.max !== undefined ? [typeof value === 'number' && value <= rule.max] : []),
    ...(rule.starts !== undefined ? [typeof value === 'string' && value.startsWith(rule.starts)] : []),
  ];
  // A rule that says nothing allows nothing.
  return tests.length > 0 && tests.every(Boolean);
}

/**
 * Null when every argument sits inside the limits, or what is wrong. Every
 * argument must be named, and every named one must be there unless it may be
 * anything: an argument left out can widen a call to everything.
 */
export function outsideLimits(args: Args, limits: Limits): string | null {
  for (const [key, value] of Object.entries(args)) {
    if (!Object.hasOwn(limits, key)) return `${key} is not one of the arguments it may give`;
    if (!fits(value, limits[key])) return `${key} is outside what was allowed`;
  }
  const missing = Object.entries(limits).find(([key, rule]) => !rule.any && args[key] === undefined);
  return missing ? `${missing[0]} is missing` : null;
}

function ruleWithin(step: Rule, standing: Rule): boolean {
  if (standing.any) return true;
  if (step.any) return false;
  if (step.is !== undefined) return fits(step.is, standing);
  if (step.in !== undefined) return fits(step.in, standing);
  if (step.max !== undefined) return standing.max !== undefined && step.max <= standing.max && standing.starts === undefined && standing.in === undefined && standing.is === undefined;
  if (step.starts !== undefined) return standing.starts !== undefined && step.starts.startsWith(standing.starts) && standing.in === undefined && standing.is === undefined && standing.max === undefined;
  return false;
}

/** Whether every call the step's limits allow is one the standing's limits allow. */
export function limitsWithin(step: Limits, standing: Limits): boolean {
  if (Object.entries(step).some(([key, rule]) => !Object.hasOwn(standing, key) || !ruleWithin(rule, standing[key]))) return false;
  return Object.entries(standing).every(([key, rule]) => rule.any || (Object.hasOwn(step, key) && !step[key].any));
}

/** Calls the limits allow, for the values they list outright: what the rules about danger are asked about. */
function combinations(limits: Limits): Args[] {
  let all: Args[] = [{}];
  for (const [key, rule] of Object.entries(limits)) {
    const values = rule.is !== undefined ? [rule.is] : (rule.in ?? []);
    if (!values.length) continue;
    all = all.flatMap((a) => values.map((v) => ({ ...a, [key]: v })));
    if (all.length > MAX_COMBINATIONS) return [];
  }
  return all;
}

export function limitLines(limits: Limits): Array<{ label: string; value: string }> {
  return Object.entries(limits).map(([key, r]) => ({
    label: key.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()),
    value: r.any
      ? 'anything'
      : [r.is !== undefined ? `only ${r.is}` : '', r.in ? `one of ${r.in.join(', ')}` : '', r.max !== undefined ? `no more than ${r.max}` : '', r.starts !== undefined ? `starting ${r.starts}` : ''].filter(Boolean).join(', '),
  }));
}

// ── Checking an offer ───────────────────────────────────────────────────────

const line = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const block = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const filled = (v: unknown): v is Args => !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length > 0;
const lines = (v: unknown): string[] => (Array.isArray(v) ? v.map((x) => line(x, 200)).filter(Boolean).slice(0, 10) : []);
const when = (v: unknown): string | null => {
  const t = typeof v === 'string' && v.trim() ? Date.parse(v) : NaN;
  return Number.isNaN(t) ? null : new Date(t).toISOString();
};

const argumentsWrong = (tool: ToolDefinition, args: Args): string | null => {
  const issues = validateArguments(tool.parameters, args);
  return issues.length ? `${tool.name} would not take those arguments (${issues.slice(0, 3).map((i) => `${i.path} ${i.message}`).join('; ')}).` : null;
};

const NEVER_WORDS = (tool: string) =>
  `${tool} can never be part of a plan: unlocking or opening anything, keys and passwords, making tools, commissioning a build and answering as you are done by you, there and then.`;

function checkStep(s: OfferStep, find: Find): Prepared | string {
  const title = line(s.title, 160);
  if (!title) return 'it needs a title saying what it does.';
  const runAfter = when(s.runAfter);
  if (s.runAfter && !runAfter) return 'runAfter must be a date and time, such as 2027-01-04T09:00:00Z.';
  const base: Prepared = {
    kind: s.kind, title, detail: block(s.detail, 600) || null, tool: null, args: null, argsHash: null, limits: null,
    serious: null, later: false, maxUses: 1, runAfter, waitFor: null, tier: null,
  };

  if (s.kind === 'think') return base;
  if (s.kind === 'ask' || s.kind === 'research') {
    const question = block(s.question, 600);
    if (!question) return s.kind === 'ask' ? 'it needs the question to ask, in "question".' : 'it needs the question to look into, in "question", with nothing of yours in it.';
    return { ...base, args: { question } };
  }
  if (s.kind === 'wait') {
    const type = line(s.waitFor?.type, 80);
    if (!type) return runAfter ? base : 'say what it waits for: a time in runAfter, or an event and the latest time in waitFor.';
    if (!isKnownEventType(type)) return `there is no event called ${type}. The events are: ${EVENT_CATALOGUE.map((e) => e.type).join(', ')}.`;
    const match = normaliseFilter(s.waitFor?.match);
    if (!match.ok) return `${match.error}.`;
    const by = when(s.waitFor?.by);
    if (!by) return 'waiting for an event needs the latest time it waits, in waitFor.by.';
    return { ...base, waitFor: { type: canonicalEventType(type), ...(match.filter.length ? { match: match.filter } : {}), by } };
  }
  if (s.kind !== 'read' && s.kind !== 'act') return 'its kind must be read, think, research, act, ask or wait.';

  const name = line(s.tool, 128);
  const tool = name ? find(name) : undefined;
  if (!tool) return `there is no tool called ${name || '(none given)'}. Use tool_search to find the right one.`;
  if (isCustomTool(tool)) return `${name} is a saved custom tool, which only runs while you are in the chat, so a plan cannot use it.`;
  const limits = filled(s.limits) ? (s.limits as Limits) : null;
  const later = s.later === true;
  // A model fills in an empty object for what it has nothing for.
  const given = s.args && typeof s.args === 'object' && !((limits || later) && !filled(s.args)) ? dropEmptyOptionalArguments(tool.parameters, s.args) : null;
  if (neverInAPlan(name, given ?? {}) && (given || s.kind === 'read')) return NEVER_WORDS(name);

  if (s.kind === 'read') {
    if (!given) return 'a read step needs its arguments in "args" ({} if it takes none).';
    const tier = callTier(tool, given);
    if (tier.effect !== 'read') return `${name} changes something, so it is an act step, not a read.`;
    // A use for each try: reading again changes nothing.
    return argumentsWrong(tool, given) ?? { ...base, tool: name, args: given, argsHash: principalArgsHash(name, given), tier, maxUses: READ_TRIES };
  }

  if (!canProve(name, given ?? undefined)) {
    return `jkai has no way to check afterwards that ${name} did what it said${given ? ' with those arguments' : ''}, so it cannot be in a plan. Do it in the chat instead.`;
  }
  const max = Number.isInteger(s.maxUses) && (s.maxUses as number) > 0 ? Math.min(MAX_USES, s.maxUses as number) : 1;

  if (given) {
    if (limits) return 'give either the exact arguments or the limits, not both.';
    const tier = callTier(tool, given);
    if (tier.effect === 'read') return `${name} changes nothing, so it is a read step, not an act.`;
    return (
      argumentsWrong(tool, given) ??
      { ...base, tool: name, args: given, argsHash: principalArgsHash(name, given), serious: seriousOf(name, given, tier.effect), tier }
    );
  }

  if (limits) {
    const properties = tool.parameters.properties as Record<string, { type?: unknown }>;
    const unknown = Object.keys(limits).find((k) => !Object.hasOwn(properties, k));
    if (unknown) return `${name} takes no argument called ${unknown}.`;
    const unnamed = (tool.parameters.required ?? []).find((k) => !Object.hasOwn(limits, k));
    if (unnamed) return `the limits must name every argument, and ${unnamed} is missing.`;
    for (const [key, rule] of Object.entries(limits)) {
      if (!plainRule(rule)) return `the limit on ${key} is not one that can be read. Use is, in, max or starts, or any on its own.`;
      if (rule.any && properties[key]?.type === 'object') return `the limit on ${key} is too loose: an object cannot be "any".`;
    }
    const calls = combinations(limits);
    if (!calls.length) return 'the limits list too many values to check. Narrow them.';
    if (calls.some((a) => neverInAPlan(name, a))) return NEVER_WORDS(name);
    if (!calls.every((a) => canProve(name, a))) return `jkai has no way to check afterwards every call those limits allow, so narrow them, or do it in the chat.`;
    const tiers = calls.map((a) => callTier(tool, a));
    const serious = calls.map((a, i) => seriousOf(name, a, tiers[i].effect)).find(Boolean);
    if (serious) return 'a step that messages somebody, spends, deletes or publishes cannot run inside limits: give its exact arguments, or mark it later.';
    const tier = highest(tiers);
    if (tier.effect === 'read') return `${name} changes nothing, so it is a read step, not an act.`;
    if (!calls.every((a) => hasUndo(name, a))) return `${name} cannot be taken back, so it cannot run inside limits: give its exact arguments, or mark it later.`;
    return { ...base, tool: name, limits, maxUses: max, tier };
  }

  if (!later) return 'an act needs its exact arguments in "args", tight limits in "limits", or "later": true when the words can only be written once the earlier steps are done.';
  if (neverInAPlan(name, {})) {
    return name.startsWith('ha_') ? 'a home step needs its device and action named now, in "args" or "limits".' : NEVER_WORDS(name);
  }
  const tier = callTier(tool, {});
  return { ...base, tool: name, later: true, serious: seriousOf(name, {}, tier.effect), tier };
}

export function checkPlan(o: OfferPlan, find: Find): Checked {
  const title = line(o.title, 200);
  const why = line(o.why, 300);
  if (!title || !why) return { ok: false, error: 'A plan needs a title, saying the act as a sentence, and one line saying why.' };
  if (!Array.isArray(o.steps) || !o.steps.length) return { ok: false, error: 'A plan needs at least one step.' };
  if (o.steps.length > MAX_STEPS) return { ok: false, error: `A plan holds ${MAX_STEPS} steps at most. Do the first part, and offer the rest afterwards.` };
  const steps: Prepared[] = [];
  for (const [i, s] of o.steps.entries()) {
    const out = checkStep(s ?? ({} as OfferStep), find);
    if (typeof out === 'string') return { ok: false, error: `Step ${i + 1}: ${out}` };
    steps.push(out);
  }
  return { ok: true, title, why, checked: lines(o.checked), touches: lines(o.touches), steps };
}

// ── When it may start, and what still needs him ─────────────────────────────

/** What one step puts in front of the next one. */
export function stepHolds(s: Pick<Prepared, 'kind' | 'tool' | 'waitFor'>): Holds {
  if (s.kind === 'read') return s.tool ? holdsOf([s.tool]) : EVERYTHING;
  if (s.kind === 'research') return { private: false, strangers: true };
  if (s.kind === 'ask') return { private: true, strangers: false };
  if (s.kind === 'wait' && s.waitFor) return EVERYTHING;
  return NOTHING;
}

/** What has been read by the time step `index` runs: where the plan came from, then every step before it. */
export const readsBefore = (origin: Holds, steps: ReadonlyArray<Pick<Prepared, 'kind' | 'tool' | 'waitFor'>>, index: number): Holds =>
  joined(origin, ...steps.slice(0, index).map(stepHolds));

/**
 * Why a step needs its own yes when it comes up, or null. Words written later are
 * always read first. Publishing is asked when the work has read his private
 * things or a stranger's words. Every other serious step needs his own press:
 * the card's, never a standing yes or the chat's.
 */
export function needsOwnYes(step: { serious: Serious | null; later: boolean }, by: Approval['by'] | null, read: Holds): 'written' | 'publish' | 'serious' | null {
  if (step.later) return 'written';
  const pressed = by === 'session' || by === 'device';
  if (step.serious === 'publish') return read.private || read.strangers ? 'publish' : pressed || by === 'chat' ? null : 'serious';
  return step.serious && !pressed ? 'serious' : null;
}

/** The standing that covers this act without asking, or null. */
export function coveredBy(may: readonly Standing[], step: Pick<Prepared, 'kind' | 'tool' | 'args' | 'limits' | 'serious' | 'later' | 'maxUses'>): Standing | null {
  if (step.kind !== 'act' || !step.tool || step.serious || step.later) return null;
  return (
    may.find(
      (s) =>
        s.on &&
        (s.undone ?? 0) < UNDONE_TOO_OFTEN &&
        s.tool === step.tool &&
        step.maxUses <= s.perDay &&
        (step.limits ? limitsWithin(step.limits, s.limits) : !!step.args && outsideLimits(step.args, s.limits) === null),
    ) ?? null
  );
}

/** Whether a step may go ahead with no press at all. */
const quiet = (s: Prepared, may: readonly Standing[], used: Map<string, number>): boolean => {
  if (s.kind === 'read') return !!s.tool && !reachesOut(s.tool);
  if (s.kind !== 'act') return true;
  const standing = coveredBy(may, s);
  if (!standing) return false;
  const uses = (used.get(standing.id) ?? 0) + s.maxUses;
  used.set(standing.id, uses);
  return uses <= standing.perDay;
};

/**
 * Whether it may start without him pressing. `may`: the standings of its
 * ambition. `today`: how often each has been used since midnight.
 */
export function mayStart(by: 'chat' | 'standing', o: { asked: boolean; origin: Origin; read: Holds; steps: Prepared[]; may: readonly Standing[]; today?: ReadonlyMap<string, number> }): boolean {
  if (by === 'chat') {
    // A step written later stops of its own accord, but one that messages or spends is never started from chat.
    return (
      o.asked &&
      !!o.origin.thread &&
      o.steps.every((s, i) => !s.serious || (s.serious === 'publish' && needsOwnYes({ serious: s.serious, later: false }, 'chat', readsBefore(o.read, o.steps, i)) === null))
    );
  }
  const used = new Map(o.today);
  return o.steps.every((s) => quiet(s, o.may, used));
}

// ── What a yes covers ───────────────────────────────────────────────────────

export interface Spec {
  title: string;
  why: string;
  ambitionId: string | null;
  origin: unknown;
  checked: string[];
  touches: string[];
  /** Which thing each serious step's id is, in the order of the steps. */
  named: Array<string | null>;
  steps: ReadonlyArray<Pick<Prepared, 'kind' | 'title' | 'detail' | 'tool' | 'args' | 'limits' | 'serious' | 'later' | 'maxUses' | 'runAfter' | 'waitFor'>>;
}

/** Everything he reads and everything that will run, in one figure. */
export function specHash(spec: Spec): string {
  const steps = spec.steps.map((s) => [s.kind, s.title, s.detail, s.tool, s.args, s.limits, s.serious, s.later, s.maxUses, s.runAfter, s.waitFor]);
  return createHash('sha256').update(canonical([spec.title, spec.why, spec.ambitionId, spec.origin, spec.checked, spec.touches, spec.named, steps])).digest('hex');
}

export const versionOf = (p: { generation: number; specHash: string }): string => `${p.generation}.${p.specHash}`;
