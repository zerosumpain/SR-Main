// src/lib/selfimprove/intake.ts
//
// Where a backlog idea can come from, and what kinds there are. PURE, and free of
// the datastore, so a page may import it.

/**
 * Which channel an idea arrived through. Here rather than in `types.ts`, which
 * reaches `$lib/db` and so cannot be imported by a page.
 *
 * A CLOSED set, stamped by the call site and never by a model. `coercePlan`
 * whitelists the fields it reads out of the author's JSON, so an idea cannot
 * arrive claiming its own provenance; `coerceSource` in `backlog.ts` is the
 * second lock.
 *
 * `unattributed` is load-bearing and permanent: 455 rows already existed when
 * this was added and there is no way to recover which channel any of them came
 * through. Guessing would be worse than saying so — the rule `driverSource`
 * follows, where a driver that could not be established reads `unknown` rather
 * than inventing a plausible one.
 */
export const IDEA_SOURCES = [
  /** Asked for by the owner on the site. */
  'owner',
  /** Mined from the questions the owner actually asked. */
  'question',
  /** A `think_build` note the daydream think loop wrote (D3, 2026-09-26). */
  'think',
  /** RETIRED 2026-09-26 (D3). A `daydream_faults` row: daydreaming tried
   *  something and could not. Kept because historical rows carry it. */
  'fault',
  /** A workflow-doctor finding that needed repo code. Escalated straight into
   *  the backlog since D3; before that, through the fault ledger. */
  'doctor',
  /** A measurement nothing writes — a hypothesis with zero pairs. */
  'starved',
  /** A shipped tool erroring or never being called. */
  'health',
  /** RETIRED 2026-09-26 (D3). The appetite ledger: a capability the site has
   *  never had. Kept because historical rows carry it. */
  'appetite',
  /** The engine's own proposal about itself. Never built by a lane. */
  'engine',
  /** RETIRED 2026-09-26 (D3). The toolsmith's own idea, had while authoring
   *  something else. Kept because historical rows carry it. */
  'toolsmith',
  /** A chat turn the owner analysed and sent to the engine. */
  'trace',
  /** A build the owner commissioned from web chat (`develop_commission`). */
  'chat',
  /** RESERVED: a build commissioned from the iPhone app, once the server can
   *  prove the request came from him. Nothing writes it yet. */
  'phone',
  /** An ask jkai could not meet: a planned capability, or one nothing on the
   *  site does (slice 7b). Queued from chat, never autobuilt (`propose.ts`). */
  'capability-gap',
  /** Queued before this field existed. Never a guess. */
  'unattributed',
] as const;
export type IdeaSource = (typeof IDEA_SOURCES)[number];

/** Who suggested it, as it reads on the page. */
export const SOURCE_LABEL: Readonly<Record<IdeaSource, string>> = {
  owner: 'Asked for by you',
  question: 'From questions you asked',
  think: 'From a daydream',
  fault: 'From an old fault record',
  doctor: 'From the workflow doctor',
  starved: 'From a measurement nothing records',
  health: 'From a tool that keeps failing',
  appetite: 'From an old scan of the site',
  engine: 'From the nightly run',
  toolsmith: 'From an old tool builder',
  trace: 'From a chat you sent in',
  chat: 'Asked for in chat',
  phone: 'Asked for on your phone',
  'capability-gap': 'Something jkai could not do',
  unattributed: 'Source not recorded',
};

export const BACKLOG_KINDS = ['tool', 'feature', 'source', 'watch', 'engine'] as const;
export type BacklogKind = (typeof BACKLOG_KINDS)[number];
