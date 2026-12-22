// What the rambler makes of the page: for each poster on the wall (and the
// four doors and the footer after it) what he does when he gets there and what
// he says. On the wall he stands on the rail (climber.ts) and makes one remark
// at a time (remark); at the doors he walks about and pays a visit
// (visitBeats, anchorFor). The visitor's own clicks get a reaction (cueBeats).
//
// He may use a figure only if it is printed on the poster he is standing at,
// written the way the poster writes it, and he works nothing out from it: the
// page is public, and the rules in $lib/now/now hold for him as well. A test
// checks every number he can say against the page itself. A figure that is not
// answering is never said as 0; he says something without one.
//
// The voice is jk's (talk.ts): dry, British, lower case, no `!` and no `:`, the
// owner as "jk". A line is read as he says it, so a figure that has just
// changed is current. Pure apart from the random source.

import { full, plural } from '$lib/now/maths';
import { percent } from '$lib/now/now';
import type { Mode } from './rig';
import type { Line } from './talk';
import type { Floor, World } from './world';

/** The posters by their address on the page, then what comes after them. */
export const TOPICS = ['top', 'crowd', 'days', 'read', 'news', 'talk', 'calls', 'models', 'cloth', 'ask', 'agents', 'lines', 'released', 'window', 'walk', 'me', 'valley', 'how', 'writing', 'footer'] as const;
export type Topic = (typeof TOPICS)[number];

export const isTopic = (s: string | null | undefined): s is Topic => !!s && (TOPICS as readonly string[]).includes(s);

/** One thing he does on a visit: a pose for a while, and maybe something to say as it starts. */
export interface Beat {
  mode: Mode;
  dur: number;
  say?: () => Line | null;
}

type N = number | null | undefined;

/** What the posters print. Everything may be missing, and missing is not nought. */
export interface ExhibitFacts {
  here?: N;
  visitors?: N;
  views?: N;
  month?: N;
  today?: N;
  best?: N;
  top?: { label: string; views: number }[];
  stories?: N;
  feeds?: N;
  opened?: N;
  /** Comments on the most discussed story, and who had it. */
  argued?: { source: string; comments: number } | null;
  callsYesterday?: N;
  callsWeek?: N;
  models?: { name: string; share: number }[];
  runs?: N;
  jobs?: N;
  clean?: N;
  questions?: N;
  worth?: N;
  tools?: N;
  toolsClean?: N;
  sessions?: N;
  toolCalls?: N;
  lines?: N;
  tests?: N;
  released?: N;
  releases?: N;
  town?: string | null;
  sky?: string | null;
  temp?: N;
  wind?: N;
  km?: N;
  steps?: N;
  bpm?: N;
  stepsToday?: N;
  valleyDay?: N;
  generation?: N;
  invented?: N;
  places?: N;
  /** Titles behind the writing door, newest first. */
  posts?: string[];
}

/** What the visitor did that he reacts to. */
export type Cue = 'hold' | 'unhold' | 'tuck' | 'explain' | 'back' | 'slid' | 'hanging';

const pick = <T>(xs: readonly T[], random: () => number): T => xs[Math.floor(random() * xs.length) % xs.length];
const has = (n: N): n is number => typeof n === 'number' && Number.isFinite(n);
const some = (n: N): n is number => has(n) && n > 0;
const none = (n: N) => n === 0;
const say = (text: string): Line => ({ text, kind: 'say' });

/** Somebody else's words in his voice, short enough for a bubble, cut at a word. */
export function short(words: string, max = 26): string {
  const t = words.trim().toLowerCase().replace(/[!:]/g, '');
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const at = cut.lastIndexOf(' ');
  return `${(at > 10 ? cut.slice(0, at) : cut).replace(/[\s,.;-]+$/, '')}...`;
}
export const quoted = (title: string, max = 26): string => `"${short(title, max)}"`;

// ---------------------------------------------------------------- what he says

/** A line, or nothing where the figure for it is missing. The order is not the order he says them in. */
type Lines = (f: ExhibitFacts) => (string | false | null | undefined)[];

/** What he does while he talks. All of it fits on a ledge no wider than he is. */
const ACTS: Record<Topic, readonly Mode[]> = {
  top: ['wave', 'point', 'idle'],
  crowd: ['wave', 'look', 'idle'],
  days: ['point', 'think', 'idle'],
  read: ['point', 'fidget', 'idle'],
  news: ['phone', 'think', 'yawn'],
  talk: ['stressed', 'surprised', 'fidget'],
  calls: ['phone', 'point', 'idle'],
  models: ['think', 'fidget', 'point'],
  cloth: ['point', 'clap', 'idle'],
  ask: ['think', 'fidget', 'idle'],
  agents: ['clap', 'point', 'fidget'],
  lines: ['point', 'surprised', 'yawn'],
  released: ['clap', 'celebrate', 'point'],
  window: ['point', 'idle', 'look'],
  walk: ['point', 'yawn', 'fan'],
  me: ['pulse'],
  valley: ['clap', 'point', 'think'],
  how: ['point', 'fidget', 'idle'],
  writing: ['study', 'point'],
  footer: ['idle', 'point'],
};

const SAYS: Record<Topic, Lines> = {
  top: (f) => [
    has(f.here) && f.here < 2 && 'just you and me, then',
    some(f.here) && f.here >= 2 && `${full(f.here)} of you here. nobody touch anything`,
    'strange ramblings. i am the strange bit',
    'mind the hole. it opens',
    'going down. hold on to something',
    'i live on this pole. rent is reasonable',
  ],
  crowd: (f) => [
    some(f.visitors) && `${full(f.visitors)} ${plural(f.visitors, 'visitor')}. not one brought biscuits`,
    some(f.visitors) && f.visitors > 1 && 'the one in the hat knows something',
    some(f.views) && `${full(f.views)} ${plural(f.views, 'page')} read. some of them on purpose`,
    none(f.visitors) && 'nobody. i did tidy up as well',
    !has(f.visitors) && 'the counter has gone for a lie down',
    'that is a lot of coats',
    'i would wave, but there is only the one pole',
  ],
  days: (f) => [
    some(f.month) && `${full(f.month)} dots. i did not put them there`,
    some(f.best) && `${full(f.best)} on the best day. it peaked`,
    some(f.today) && `${full(f.today)} today, and it is not over`,
    has(f.month) && none(f.today) && 'none yet today. early doors',
    none(f.month) && 'not one. tough crowd',
    'four weeks of it. i felt every one',
    'somebody sat and counted these',
    'he walks along the top all day. show-off',
  ],
  read: (f) => [
    f.top?.[0] && `${short(f.top[0].label, 22)} is winning. it is not a race`,
    f.top?.[0] && `${full(f.top[0].views)} ${plural(f.top[0].views, 'view')} for the big pile. i have read the top sheet`,
    f.top && f.top.length > 1 && `spare a thought for ${short(f.top.at(-1)!.label, 22)}`,
    f.top && !f.top.length && 'nobody has read anything. same',
    'lift with your knees',
    'i am told paper is quite retro',
    'i lean on the short ones',
  ],
  news: (f) => [
    some(f.stories) && `${full(f.stories)} ${plural(f.stories, 'story', 'stories')} in a day. slow down, world`,
    some(f.opened) && `jk opened ${full(f.opened)} in a month. i saw that`,
    none(f.opened) && 'jk opened none of it. busy, apparently',
    some(f.feeds) && `${full(f.feeds)} ${plural(f.feeds, 'source')}. all of them certain`,
    none(f.stories) && 'no news. good, is it',
    'side two is worse',
    'it does not do requests',
    'i only wanted the weather',
  ],
  talk: (f) => [
    f.argued && some(f.argued.comments) && `${full(f.argued.comments)} ${plural(f.argued.comments, 'comment')}. nobody changed their mind`,
    f.argued && `${short(f.argued.source, 20)} is at it again`,
    f.argued === null && 'nobody is arguing. suspicious',
    'the next train is an argument',
    'i do not read the comments. doctor said',
    'clack clack clack. all day, this',
  ],
  calls: (f) => [
    some(f.callsYesterday) && `${full(f.callsYesterday)} ${plural(f.callsYesterday, 'call')}. and it still asks me nothing`,
    some(f.callsWeek) && `${full(f.callsWeek)} in the week. chatty, for a website`,
    none(f.callsYesterday) && 'not one call. it must have known',
    'it is made of the thing it counts. clever',
    'i would have picked up. eventually',
    'have you tried asking it nicely',
  ],
  models: (f) => [
    f.models?.[0] && f.models.length > 1 && `${percent(f.models[0].share)} of it is ${short(f.models[0].name, 20)}. teacher's pet`,
    f.models && f.models.length > 1 && `${short(f.models.at(-1)!.name, 20)} got ${percent(f.models.at(-1)!.share)}. bless`,
    f.models && !f.models.length && 'nobody is thinking. same here',
    'i am not on the list. i did ask',
    'do not lean on the pipes',
    'it all comes out in the wash',
  ],
  cloth: (f) => [
    some(f.runs) && `${full(f.runs)} ${plural(f.runs, 'job')} ran. i ran none of them`,
    has(f.clean) && some(f.runs) && f.clean < 1 && `${percent(f.clean)} with no errors. the rest is character`,
    has(f.clean) && some(f.runs) && f.clean === 1 && `${percent(f.clean)} with no errors. i do not trust it`,
    some(f.jobs) && `${full(f.jobs)} ${plural(f.jobs, 'kind')} of job. i have none`,
    none(f.runs) && 'no jobs all week. living the dream',
    'nice curtains',
    'do not pull that one',
    'mind your sleeves',
  ],
  ask: (f) => [
    some(f.questions) && `${full(f.questions)} ${plural(f.questions, 'question')}. mine was about tea`,
    has(f.worth) && `${percent(f.worth)} worth knowing. beats my average`,
    some(f.tools) && `${full(f.tools)} ${plural(f.tools, 'time')} it needed a tool. i have a rope`,
    has(f.toolsClean) && some(f.tools) && `${percent(f.toolsClean)} of them worked. do not ask about the others`,
    none(f.questions) && 'no questions yet. it is warming up',
    'one asks, one answers. i just hang about',
    'i had a question. gone now',
    'they never look at each other',
  ],
  agents: (f) => [
    some(f.sessions) && `${full(f.sessions)} ${plural(f.sessions, 'session')}. jk calls this working`,
    some(f.toolCalls) && `${full(f.toolCalls)} ${plural(f.toolCalls, 'tool call')}. one of them drew me`,
    none(f.sessions) && 'nobody at work. finally, some peace',
    'do not stare at it. i did, once',
    'they write it, jk argues. teamwork',
    'round and round. i know the feeling',
  ],
  lines: (f) => [
    some(f.lines) && `${full(f.lines)} ${plural(f.lines, 'line')}. i am in there somewhere`,
    some(f.tests) && `${full(f.tests)} ${plural(f.tests, 'line')} just checking the others`,
    'that is a long way down. after you',
    'i did not bring trunks',
    'nobody has read it all. be honest',
    'if the monster asks, i was never here',
  ],
  released: (f) => [
    some(f.released) && f.released > 1 && `${full(f.released)} new versions today. it cannot sit still`,
    f.released === 1 && '1 new version today. steady',
    none(f.released) && 'nothing out today. it is only resting',
    some(f.releases) && `${full(f.releases)} since the first. still not finished`,
    'it was fine how it was',
    'new version. same me',
    'they never ask me first',
  ],
  window: (f) => [
    !!f.town && `${short(f.town, 18)}. that is as much as you are getting`,
    has(f.temp) && f.temp < 8 && `${degrees(f.temp)}. i am not dressed for it`,
    has(f.temp) && f.temp >= 8 && `${degrees(f.temp)}. shorts, if you are from there`,
    !!f.sky && `${f.sky.toLowerCase()}, it says. i can see that`,
    has(f.wind) && f.wind >= 1 && `${full(f.wind)} km/h of wind. hold on to your hat`,
    f.town === null && 'curtains are shut. come back later',
    'i like a window. no draught',
    'somebody ought to wash this',
    'weather. there was some yesterday as well',
  ],
  walk: (f) => [
    some(f.km) && `${full(f.km)} km on foot. i do mine up and down`,
    some(f.steps) && `${full(f.steps)} ${plural(f.steps, 'step')} this year. jk never brought me back a thing`,
    none(f.km) && 'back to nought. happy new year',
    'could have got the bus',
    'my legs ache just looking at it',
    'all that way and no souvenirs',
  ],
  me: (f) => [
    has(f.bpm) && `${full(f.bpm)} a minute. mine is drawn on`,
    has(f.bpm) && 'still going, then. good',
    !has(f.bpm) && 'no reading. the watch is having a think',
    some(f.stepsToday) && `${full(f.stepsToday)} ${plural(f.stepsToday, 'step')} today. i counted along`,
    none(f.stepsToday) && 'no steps yet today. no judgement',
    'that is jk, that. the round one',
    'shoes off next time',
  ],
  valley: (f) => [
    some(f.valleyDay) && `day ${full(f.valleyDay)} in there. nobody has told them`,
    some(f.invented) && `${full(f.invented)} inventions. still no kettle`,
    some(f.generation) && f.generation > 1 && `${full(f.generation)} generations. they grow up so fast`,
    some(f.places) && `${full(f.places)} ${plural(f.places, 'place')} found. i have found one pole`,
    'one of them has my walk',
    'i chop wood down there. do not tell jk',
    'looks nice from up here',
  ],
  how: () => ['small print. i am in it somewhere', 'if it is a dash, nobody knows. me included', 'that is the end of my pole', 'jk checked it. twice, he says', 'nobody reads this bit. thank you'],
  writing: (f) => {
    const posts = (f.posts ?? []).slice(0, 2).map((p) => quoted(p));
    return [...posts.flatMap((t) => [`${t}. jk wrote that`, `i read ${t} twice. still lost`]), 'four doors. i have tried them all', 'jk writes things down. i read them', 'go on, have a read'];
  },
  footer: () => ["you've reached the bottom. well done", 'that is the lot', 'end of the line', "that's how i work, that link", 'right. back up, is it'],
};
const degrees = (n: number) => `${n < 0 ? 'minus ' : ''}${Math.abs(n)}°`;

/** What he has said already, by the place of the line in its list, because the figure in it may have changed since. */
export type Said = Map<Topic, number[]>;

/**
 * Something to say here that he has not said yet; once he has said it all he
 * starts again, though never with the one he said last. Null only if a topic
 * has nothing at all to say.
 */
export function remark(topic: Topic, f: ExhibitFacts, said: Said, random: () => number = Math.random): Line | null {
  const lines = SAYS[topic](f);
  const can = lines.flatMap((l, i) => (l ? [i] : []));
  const before = said.get(topic) ?? [];
  let fresh = can.filter((i) => !before.includes(i));
  // The first thing he says about a poster is about what is on it, if there is anything on it.
  if (!before.length && fresh.some((i) => /\d/.test(lines[i] as string))) fresh = fresh.filter((i) => /\d/.test(lines[i] as string));
  const again = !fresh.length;
  const from = fresh.length ? fresh : can.length > 1 ? can.filter((i) => i !== before.at(-1)) : can;
  if (!from.length) return null;
  const i = pick(from, random);
  said.set(topic, again ? [i] : [...before, i]);
  return say(lines[i] as string);
}

/** What he does while he says it. */
export const actFor = (topic: Topic, random: () => number = Math.random): Mode => pick(ACTS[topic], random);

/** Everything he could say here with these figures. For the tests. */
export const everyLine = (topic: Topic, f: ExhibitFacts): string[] => SAYS[topic](f).filter((l): l is string => !!l);

/** What he does on a visit to `topic`, off the rail. `facts` is read again as each beat starts. */
export function visitBeats(topic: Topic, facts: () => ExhibitFacts, said: Said = new Map(), random: () => number = Math.random): Beat[] {
  return ACTS[topic].slice(0, 2).map((mode, i) => ({ mode, dur: i ? 3 : 5, say: () => remark(topic, facts(), said, random) }));
}

/** His reaction to something the visitor did. */
export function cueBeats(cue: Cue, random: () => number = Math.random): Beat[] {
  const line = (xs: string[]) => () => say(pick(xs, random));
  switch (cue) {
    case 'hold':
      return [{ mode: 'idle', dur: 1.6, say: line(['holding still. not breathing either', 'statues, is it']) }];
    case 'unhold':
      return [{ mode: 'idle', dur: 1.2, say: line(['and breathe', 'phew']) }];
    case 'tuck':
      return [{ mode: 'surprised', dur: 1.6, say: line(['not the cupboard. i will be good', 'oi. i live here']) }];
    case 'explain':
      return [{ mode: 'point', dur: 2, say: line(["that's all about me, that", 'go on, read up on me']) }];
    case 'back':
      return [{ mode: 'wave', dur: 1.6, say: line(['missed me', 'right, where was i']) }];
    case 'slid':
      // The visitor jumped several posters and he had to follow.
      return [{ mode: 'fan', dur: 2, say: line(['express service', 'my hands are warm now', 'warn me next time', 'missed all the good ones']) }];
    case 'hanging':
      // The visitor has stopped half way through a cut, and so has he.
      return [{ mode: 'wall', dur: 2, say: line(['up or down. my arms', 'half a poster. brave choice', 'take your time. i am only hanging here', 'this is not a stop']) }];
  }
}

// ---------------------------------------------------------------- where he stands, off the rail

export interface Box {
  x1: number;
  x2: number;
  top: number;
  bottom: number;
}

export interface Anchor {
  floor: Floor;
  x: number;
  /** Which way to face the interesting part, or 0 for straight on. */
  face: -1 | 0 | 1;
}

/**
 * Where to stand to look at a section: on the floor inside (or along the top
 * of) its box nearest its interesting part, preferring to stand above it and
 * look down. `extra` adds a cost per floor (Infinity rules one out: off
 * screen, say). Null when no floor runs through the box.
 */
export function anchorFor(w: World, box: Box, focus: { x: number; y: number }, extra: (f: Floor) => number = () => 0): Anchor | null {
  let best: Anchor | null = null;
  let bestCost = Infinity;
  for (const f of w.floors) {
    const more = extra(f);
    if (f.y < box.top - 12 || f.y > box.bottom + 12 || !Number.isFinite(more)) continue;
    const lo = Math.max(f.x1, box.x1) + w.margin;
    const hi = Math.min(f.x2, box.x2) - w.margin;
    if (hi < lo) continue;
    const x = Math.max(lo, Math.min(hi, focus.x));
    // Below the thing he is looking at costs more: he would be looking up at it.
    const cost = Math.abs(f.y - focus.y) * (f.y > focus.y ? 1.6 : 1) + Math.abs(x - focus.x) * 0.5 + more;
    if (cost < bestCost) {
      bestCost = cost;
      best = { floor: f, x, face: focus.x > x + 8 ? 1 : focus.x < x - 8 ? -1 : 0 };
    }
  }
  return best;
}
