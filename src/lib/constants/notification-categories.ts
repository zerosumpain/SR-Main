// Lives in $lib/constants, not beside notifyOwner in $lib/server/notify, so the
// client-safe `notify` workflow node definition can offer the categories as a
// dropdown: nothing under $lib/server may reach the browser. The server module
// re-exports it and keeps the lookups.
/**
 * Everything the site can tell you about, named once.
 *
 * A category is the unit a person routes. Not an event type — there are dozens
 * of those and nobody wants a switchboard — and not a severity, because "tell
 * me about builds on WhatsApp and health on the phone" is a sentence about
 * subject matter, not urgency.
 *
 * The defaults reproduce today's behaviour as closely as a routed system can:
 * everything that currently reaches WhatsApp keeps reaching WhatsApp. Native is
 * on as well, because the phone collecting a copy costs nothing and an empty
 * inbox on the first run looks like a broken feature.
 *
 * `minIntervalSeconds` is a floor between two notifications IN THE SAME
 * category. Health's three hours is John's, stated in the brief; the rest are 0
 * because a build result and a deploy failure are events, not readings, and
 * suppressing the second one loses information rather than noise.
 */
export interface NotificationCategory {
  id: string;
  label: string;
  /** One line, shown under the label on the phone's settings screen. */
  description: string;
  whatsapp: boolean;
  native: boolean;
  minIntervalSeconds: number;
}

export const NOTIFICATION_CATEGORIES: readonly NotificationCategory[] = [
  {
    id: 'health',
    label: 'Health',
    description: 'Recovery, HRV, resting heart rate and sleep, when they move.',
    whatsapp: false,
    native: true,
    // Three hours, from the brief. The watcher polls far more often than this;
    // the floor is what makes that safe.
    minIntervalSeconds: 3 * 60 * 60,
  },
  {
    id: 'chat',
    label: 'jkai',
    // The reply-ready budget (decision 16) is stated here because this is the
    // line the phone's settings screen shows; keep it in step with Core's
    // REPLY_PUSH_BUDGET_LINE in $lib/workflows/chat/reply-push (a test pins it).
    description: 'A turn that finished while you were away, or one waiting on you. Reply-ready pushes for turns sent from the phone: at most 5 a day, one per thread per 10 minutes; the rest wait in the thread.',
    // NOT WhatsApp by default, and this is the one default that is not simply
    // "keep today's behaviour". These alerts previously reached NOTHING — the
    // push shim they went through was empty — and chat already escalates to
    // WhatsApp by another path (`wa-escalation.ts`). Routing them there too
    // would double a channel rather than restore one.
    whatsapp: false,
    native: true,
    minIntervalSeconds: 0,
  },
  {
    id: 'build',
    label: 'Builds',
    description: 'Workflow runs reaching a terminal state.',
    whatsapp: true,
    native: true,
    minIntervalSeconds: 0,
  },
  {
    id: 'deploy',
    label: 'Deploys',
    description: 'Releases, and anything that stopped one reaching production.',
    whatsapp: true,
    native: true,
    minIntervalSeconds: 0,
  },
  {
    id: 'uptime',
    label: 'Uptime',
    description: 'A service that stopped answering, and when it came back.',
    whatsapp: true,
    native: true,
    minIntervalSeconds: 0,
  },
  {
    id: 'intel',
    label: 'Intel',
    description: 'High-significance alerts from the intelligence engine.',
    whatsapp: true,
    native: true,
    minIntervalSeconds: 0,
  },
  {
    id: 'news',
    label: 'News',
    description: 'A story the desk ranked high enough to interrupt you for.',
    whatsapp: false,
    native: true,
    minIntervalSeconds: 60 * 60,
  },
  {
    id: 'research',
    label: 'Research',
    description: 'A piece of research that finished or changed its answer, and one round-up a day of the rest. iPhone only.',
    // The phone only, as news and daydreams are: something to read, not something to answer.
    whatsapp: false,
    native: true,
    // Each notice has a key of its own, so none is raised twice.
    minIntervalSeconds: 0,
  },
  {
    id: 'daydream',
    label: 'jkai noticed',
    description: 'Something jkai noticed, and what it did or can do about it. iPhone only.',
    // The phone only (owner, 2026-11-10). Every daydream raise also passes
    // `DAYDREAM_CHANNELS`, which closes WhatsApp whatever a stored route says.
    whatsapp: false,
    native: true,
    // Per NOTE, not per category: the think loop passes each note's own dedupe
    // key, so this only stops the same note being raised twice in a day. The
    // rate limit is the loop itself — at most two notes a cycle, one cycle
    // every 45 minutes in waking hours — and a category-wide floor would
    // silently eat the second note of every cycle.
    minIntervalSeconds: 24 * 60 * 60,
  },
  {
    id: 'wishlist',
    label: 'Wish list',
    description: 'A listing that meets what you asked for, or a price you are watching that fell.',
    whatsapp: true,
    native: true,
    // No floor: the sweep already folds one item's finds into one message and
    // only re-alerts a listing when its price falls again, so a second message
    // is always news.
    minIntervalSeconds: 0,
  },
  {
    id: 'connections',
    label: 'Connections that need you',
    description: 'An account that needs signing in again, or a service that stopped working.',
    whatsapp: true,
    native: true,
    // The reminder cadence. The connector watcher checks every 30 minutes and
    // tells you on the transition; while it stays broken, this floor — scoped
    // per connector by the dedupe key — is what makes the next message a
    // twice-daily reminder rather than a half-hourly nag.
    minIntervalSeconds: 12 * 60 * 60,
  },
  {
    id: 'access',
    label: 'Access requests',
    description: 'Someone asked to join the site from the welcome page.',
    // Both, like every event a person is waiting on. The form is rate-limited
    // per address and a second request from the same email while one is
    // pending is never raised, so there is no floor to set here.
    whatsapp: true,
    native: true,
    minIntervalSeconds: 0,
  },
  {
    id: 'family',
    label: 'Family travel',
    description: 'Someone has not left when they usually do, a journey running long, time to leave for something in the diary.',
    // Phone only: these are "have a look" nudges, and each kind stays off
    // until it is switched on at /home/people. Every raise carries a dedupe
    // key per occurrence, so no floor is needed on the category.
    whatsapp: false,
    native: true,
    minIntervalSeconds: 0,
  },
  {
    id: 'reminder',
    label: 'Reminders',
    description: 'Reminders you asked for — "Do it for me" on a daydream note, at the time it said.',
    // Both: a reminder you asked for has to arrive wherever you are. Each one
    // is a single scheduled event with its own key, so there is no floor.
    whatsapp: true,
    native: true,
    minIntervalSeconds: 0,
  },
  {
    id: 'captures',
    label: 'Captures',
    description: 'A recording from the phone has been analysed and is ready to review.',
    // Phone only: the review screen is on the phone, and a capture is the
    // owner's own action, not news he needs chasing on WhatsApp. One raise per
    // capture (keyed by its id), so no floor.
    whatsapp: false,
    native: true,
    minIntervalSeconds: 0,
  },
  {
    id: 'drive',
    label: 'Drive',
    description: 'Attachments saved from important mail, and what jkai found in them.',
    // Phone only. Raised by SR-Jkai-Core's mail-filing rules, one per email
    // (keyed by the message), with an `sr://drive?…` url — and the WhatsApp
    // text prefixes the site origin onto any url, which turns `sr://` into a
    // dead link. The entry is byte-identical in Core's catalogue: Core maps an
    // unknown category to `system`.
    whatsapp: false,
    native: true,
    minIntervalSeconds: 0,
  },
  {
    id: 'money',
    label: 'Money',
    description: 'The account heading too low, an offer about to end, a saving worth taking, and a round-up on Sunday. iPhone only.',
    // Phone only: each one carries a balance or a bill, and a tap opens the
    // page behind the sign-in. Switch WhatsApp on in settings to have both.
    whatsapp: false,
    native: true,
    // SR-Spend decides what is worth saying and how often, and remembers what
    // has been said ($lib/server/notify/money-watch): a floor here would only
    // swallow the second of two different things.
    minIntervalSeconds: 0,
  },
  {
    id: 'wildmind',
    label: 'Wildmind',
    description: 'When JKai or Wren dies, whatever level you have set. And once a day, without a sound, the best thing they invented. iPhone only.',
    // Phone only: a tap opens the app's own page (`sr://wildmind/…`), and this
    // is a hobby rather than something to be chased about on WhatsApp.
    whatsapp: false,
    native: true,
    // Each death and each day's discovery has a ledger row of its own that is
    // only ever written once ($lib/wildmind/watch), so there is no floor.
    minIntervalSeconds: 0,
  },
  {
    id: 'security',
    label: 'Security advisories',
    description: 'The weekly check of what the site runs against published vulnerabilities.',
    whatsapp: true,
    native: true,
    // Weekly by construction, and each run's message is deduped on its run id;
    // a floor here would only ever swallow a manual re-run's result.
    minIntervalSeconds: 0,
  },
  {
    id: 'system',
    label: 'Everything else',
    description: 'Anything that has not been given a category of its own yet.',
    whatsapp: true,
    native: true,
    minIntervalSeconds: 0,
  },
] as const;
