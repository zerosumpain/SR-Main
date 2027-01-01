// The owner's private reads, offered to chat (overhaul plan 2026-10-28, P2-2,
// slice 7a): spend_ledger, diary, health_hub, health_series and
// health_activities. One implementation with the daydream think loop
// (`./spend.server`, `./diary.server`, `./health.server`, re-exported by
// `$lib/daydream/think/{reads,health}`), so chat and daydream can never
// disagree about what a pound or a night's sleep was.
//
// The household's reads joined them 2026-11-01 (owner: questions about the
// family's health, comparisons, benchmarks and "who has the most average
// steps over the last 6 days"): household_patterns is daydream's own tool
// (`./household.server`), and household_daily does the sums over any window
// (`./household-daily.server`). Toolset 'people', member-forbidden on both
// sides: the most sensitive data the site holds stays the owner's.
//
// All of them (with the four photo reads below) are reads, owner-only and NOT member-safe (they are not on the
// contract's MEMBER_SAFE_TOOLS list, so `executeTool` refuses any member; the
// handler's `refuseUnlessOwner` is the second wall). Not offered to WhatsApp or
// the heartbeat, whose whitelists name their tools.
//
// Registered from here (src/hooks.server.ts imports this module at boot), not
// imported by $lib/tools/registry: the domain registers its own chat tools, as
// $lib/daydream/chat-tools does, so the registry never imports a domain back.

import { register } from '$lib/tools/registry-internal';
import { refuseUnlessOwner } from '$lib/tools/tools/owner-only';
import { diaryTool } from './diary.server';
import { ownerRead } from './owner-read';
import { askPlan, askSpend, fixSpend, markPlan } from './spend.server';
import './coach-chat-tools';
import { MOVEMENT_SECTIONS } from './household';
import { DAILY_METRICS } from './household-daily';
import { HUB_SECTIONS, activitiesTool, healthHubTool, healthSeriesDescription, healthSeriesTool } from './health.server';

/** SR-Spend's own list ($lib/plan/say there). It answers a view it does not know with the ones it does. */
const PLAN_VIEWS = ['overview', 'forecast', 'year', 'savings', 'offers', 'debts', 'budget', 'worth', 'invest', 'pension', 'alerts'] as const;

register({
  name: 'spend_ledger',
  description:
    "The owner's spending, already joined up: every bank, card and PayPal payment once, under the shop's name, with its category, what was bought where an email or PayPal says, and card repayments, savings and own transfers left out. Use this FIRST for any question about money spent, payments, subscriptions, bills, refunds, PayPal purchases or receipts. Do not call TrueLayer or PayPal through api_call, or search Gmail for receipts, unless this says it does not hold the answer. Totals are already added up: quote them, with the notes that qualify them, and give the page link. In a workflow step pass fresh and rows, then read data.count, data.total (pounds), data.rows and data.upToDate. Read-only.",
  parameters: {
    type: 'object',
    properties: {
      about: { type: 'string', description: 'What it is about, in a word or two: a payee ("Amazon"), a kind of spending ("groceries", "eating out"), or a thing bought. Leave out for all spending.' },
      view: {
        type: 'string',
        enum: ['summary', 'payments', 'payee', 'regular', 'upcoming', 'compare', 'unexplained'],
        description: 'summary (default): total, split and largest. payments: the list. payee: one payee\'s history, cycle and price changes. regular: subscriptions and bills still running, with the monthly cost. upcoming: due in the next 30 days. compare: against the period before. unexplained: payments with no shop or category, possible double charges, cards not linked.',
      },
      period: { type: 'string', enum: ['today', 'yesterday', 'this_week', 'last_week', 'this_month', 'last_month', 'this_year', 'all'], description: 'A named stretch of time. Otherwise use from and to, or days.' },
      from: { type: 'string', description: 'First day, YYYY-MM-DD.' },
      to: { type: 'string', description: 'Last day, YYYY-MM-DD. Default today.' },
      days: { type: 'number', minimum: 1, maximum: 400, description: 'The last this many days. Default 30.' },
      group_by: { type: 'string', enum: ['category', 'payee', 'month', 'week', 'day', 'via', 'source', 'country'], description: 'How a summary or comparison is split.' },
      paid_by: { type: 'string', enum: ['account', 'card', 'paypal'], description: 'Only payments made this way.' },
      kind: { type: 'string', enum: ['spend', 'income', 'refund', 'card_repayment', 'savings', 'own_transfer', 'all'], description: 'Default spend. Use income for money in, refund for money back.' },
      min: { type: 'number', description: 'Smallest payment, in pounds.' },
      max: { type: 'number', description: 'Largest payment, in pounds.' },
      abroad: { type: 'boolean', description: 'Only card payments made outside the UK.' },
      limit: { type: 'number', minimum: 1, maximum: 100, description: 'Most rows to list. Default 25.' },
      fresh: { type: 'boolean', description: 'Read the bank and PayPal first if they were last read over an hour ago. Takes up to a minute and works once a day, so only for a scheduled workflow about today, or when he asks for the very latest.' },
      rows: { type: 'boolean', description: 'For a workflow step: also give the payments as data.rows, each { day, payee, category, pounds, what, paidFrom }, so the step can sort and add them up itself.' },
    },
    required: [],
  },
  category: 'Money',
  toolset: 'money',
  effect: 'read',
  surfaces: ['chat', 'app'],
  handler: async (args, ctx) => {
    const refused = refuseUnlessOwner('spend_ledger', ctx);
    if (refused) return refused;
    try {
      const { text, url, ...figures } = await askSpend(args ?? {});
      return { success: true, data: { label: "The owner's spending, from the joined ledger", text, url: url ?? '/projects/spend', ...figures } };
    } catch (err) {
      return { success: false, error: `spend_ledger could not be read: ${err instanceof Error ? err.message : String(err)}`.slice(0, 300) };
    }
  },
});

register({
  name: 'spend_correct',
  description:
    "Put the spend ledger right when John says a payment or a payee is filed wrongly: give it a category, a better name, or the right kind (his own transfer, a card repayment, income…). With only `about` it covers every payment to that payee, past and to come; add the day and amount for one payment. The bank's own data is never changed, and every correction can be undone by its id. If it says a name could mean several, ask him which.",
  parameters: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: ['correct', 'undo', 'list'], description: 'correct (default), undo one by its id, or list the corrections that stand.' },
      about: { type: 'string', description: 'The payee, as spend_ledger names it.' },
      category: { type: 'string', enum: ['Groceries', 'Eating out', 'Shopping', 'Transport', 'Fuel', 'Home and rent', 'Bills and utilities', 'Subscriptions', 'Entertainment', 'Health', 'Personal care', 'Travel', 'Finance and banking', 'Cash', 'Gifts and charity', 'Education', 'Family and children', 'Pets', 'Government and tax', 'Transfers to people', 'Other'], description: 'The right category. Give one of category, rename_to and kind.' },
      rename_to: { type: 'string', description: 'What the payee should be called.' },
      kind: { type: 'string', enum: ['spend', 'income', 'refund', 'card_repayment', 'savings', 'own_transfer', 'paypal_move'], description: 'What the money really did.' },
      day: { type: 'string', description: 'For one payment: its day, YYYY-MM-DD.' },
      amount: { type: 'number', description: 'For one payment: its amount in pounds.' },
      id: { type: 'number', description: 'For undo: the id of the correction.' },
    },
    required: [],
  },
  category: 'Money',
  toolset: 'money',
  effect: 'mutate',
  confirm: 'light',
  surfaces: ['chat', 'app'],
  handler: async (args, ctx) => {
    const refused = refuseUnlessOwner('spend_correct', ctx);
    if (refused) return refused;
    const { action, id, ...rest } = args ?? {};
    const body = action === 'undo' ? { undo: id } : action === 'list' ? { list: true } : rest;
    try {
      const done = await fixSpend(body);
      return { success: true, data: { text: done.text, url: '/projects/spend', ...(done.id ? { undo: { action: 'undo', id: done.id } } : {}) } };
    } catch (err) {
      return { success: false, error: `Nothing was corrected: ${err instanceof Error ? err.message : String(err)}`.slice(0, 700) };
    }
  },
});

register({
  name: 'money_plan',
  description:
    "The household's money from here on, worked out from the ledger and what the owner has filled in: whether the account lasts to payday, the year ahead, ways to save and what each is worth, offers on the market, debts and the quickest way out, this month against its limits, what is owned and owed, where a spare pound goes, and pensions. Use it for \"can I afford\", \"how much will I have\", \"how can I save\", \"what should I do with\", \"when will it be paid off\", \"am I on track to retire\". For money already spent use spend_ledger. Every figure is already worked out: quote it with what it assumes and give the page link. Ideas and general rules, never regulated advice: do not tell him to buy a named investment or to move a pension. Read-only.",
  parameters: {
    type: 'object',
    properties: {
      view: {
        type: 'string',
        enum: [...PLAN_VIEWS],
        description: 'overview (default): the lot in brief. forecast: the balance to payday and what is due. year: month by month. savings: every idea, with its id. offers: what was found on the market and when. debts. budget: this month against its limits. worth: owned less owed. invest: where the next pound goes. pension. alerts: what he has been told, with ids.',
      },
    },
    required: [],
  },
  category: 'Money',
  toolset: 'money',
  effect: 'read',
  surfaces: ['chat', 'app'],
  handler: async (args, ctx) => {
    const refused = refuseUnlessOwner('money_plan', ctx);
    if (refused) return refused;
    try {
      const { text, url } = await askPlan(args?.view);
      return { success: true, data: { label: "The household's money plan", text, url: url ?? '/projects/spend' } };
    } catch (err) {
      return { success: false, error: `The money plan could not be read: ${err instanceof Error ? err.message : String(err)}`.slice(0, 400) };
    }
  },
});

register({
  name: 'money_mark',
  description:
    'Record his answer to something the money plan raised. For a way to save, give its id from money_plan (view savings) and a state: doing, done, no (not for him) or new (put it back). For an alert he does not want again, give its id from money_plan (view alerts). It only keeps a note: it switches, cancels, moves and pays nothing. Only when he says so.',
  parameters: {
    type: 'object',
    properties: {
      idea: { type: 'string', description: 'The id of a way to save.' },
      alert: { type: 'string', description: 'The id of an alert to close. With state new, it is opened again.' },
      state: { type: 'string', enum: ['doing', 'done', 'no', 'new'], description: 'What he said about it.' },
    },
    required: [],
  },
  category: 'Money',
  toolset: 'money',
  effect: 'mutate',
  confirm: 'light',
  surfaces: ['chat', 'app'],
  handler: async (args, ctx) => {
    const refused = refuseUnlessOwner('money_mark', ctx);
    if (refused) return refused;
    try {
      const { text } = await markPlan(args ?? {});
      return { success: true, data: { text, url: args?.alert ? '/projects/spend/alerts' : '/projects/spend/save' } };
    } catch (err) {
      return { success: false, error: `Nothing was marked: ${err instanceof Error ? err.message : String(err)}`.slice(0, 400) };
    }
  },
});

register({
  name: 'diary',
  description:
    'John\'s diary: his calendar with the events he told jkai to ignore already removed (kit reminders and the like). Prefer this to apple_calendar_list for "what\'s on", "am I free", "what have I got this week". Dates accept YYYY-MM-DD or relative forms ("today", "-7d", "+14d"). A calendar that cannot be read is unknown, never empty. Read-only.',
  parameters: {
    type: 'object',
    properties: {
      from: { type: 'string', description: 'Start. Default "today".' },
      to: { type: 'string', description: 'End. Default "+14d".' },
      query: { type: 'string', description: 'Optional text to match in title or location.' },
    },
    required: [],
  },
  category: 'Calendar',
  toolset: 'apple-calendar',
  effect: 'read',
  surfaces: ['chat', 'app'],
  handler: ownerRead('diary', "John's diary, with his excluded events removed", (args) => diaryTool(args), '/jkai/daydreams/calendar'),
});

register({
  name: 'health_hub',
  description:
    "What /health has concluded about John right now: the one-line read, readiness and its factors, the instruments with what each means, forecasts, ranked moves, every tripwire with its meaning, today's proposed session, live experiments and the verdict. Read this before advising on his health, so the answer builds on the health page rather than contradicting it. Read-only.",
  parameters: {
    type: 'object',
    properties: {
      sections: {
        type: 'array',
        items: { type: 'string', enum: [...HUB_SECTIONS] },
        description: 'Only these sections. Omit for all of them.',
      },
    },
    required: [],
  },
  category: 'Health Data',
  toolset: 'health',
  effect: 'read',
  surfaces: ['chat', 'app'],
  handler: ownerRead('health_hub', 'The /health digest (written by SR-Health)', (args) => healthHubTool(args), '/health'),
});

register({
  name: 'health_series',
  description: `${healthSeriesDescription()} Read-only.`,
  parameters: {
    type: 'object',
    properties: {
      metric: { type: 'string', description: 'One series key, exactly as listed.' },
      days: { type: 'number', minimum: 7, maximum: 120, description: 'Window in days, 7–120. Default 28.' },
    },
    required: ['metric'],
  },
  category: 'Health Data',
  toolset: 'health',
  effect: 'read',
  surfaces: ['chat', 'app'],
  handler: ownerRead('health_series', "One of John's health metrics by day", (args) => healthSeriesTool(args), '/health'),
});

register({
  name: 'health_activities',
  description:
    "John's recent activities: workouts from Apple Health and the outings the SR iPhone app caught in the background ('caught by the app') — type, when, distance, duration, pace, heart rate. No coordinates. Read-only.",
  parameters: {
    type: 'object',
    properties: { limit: { type: 'number', minimum: 5, maximum: 60, description: 'Most recent N, 5–60. Default 30.' } },
    required: [],
  },
  category: 'Health Data',
  toolset: 'health',
  effect: 'read',
  surfaces: ['chat', 'app'],
  handler: ownerRead('health_activities', "John's recent workouts and outings", (args) => activitiesTool(args), '/health'),
});

register({
  name: 'household_now',
  description:
    "Where everyone in the household is right now, John included: at home or out, the named place, how far from home and how long ago each was seen. Use for \"where is …\", \"is anyone home\", \"has … left yet\". Never a coordinate or an address; someone not sharing is reported as not sharing.",
  parameters: {
    type: 'object',
    properties: { person: { type: 'string', description: 'Optional: one person by name. Default everyone.' } },
    required: [],
  },
  category: 'Family',
  toolset: 'people',
  effect: 'read',
  surfaces: ['chat', 'app'],
  handler: ownerRead('household_now', 'Where everyone is now (/home/people)', async (args) => {
    const { householdNowTool } = await import('./household-now.server');
    return householdNowTool(args);
  }, '/home/people'),
});

register({
  name: 'household_patterns',
  description:
    "The household (everyone on /home/people): ninety days of movement patterns, today's forecast, the weekly digest and month-by-month history. Sections: summary (sharpest findings and one line a person), person (one person in depth: places, routines, time out, steps), forecast (each person's rest of today, anything off routine, forecast accuracy), steps (90-day step averages a person, weekday vs weekend, by weekday, home vs out), together (who is out with whom), habits (household routines and outings), week (each person's last seven days: steps, sleep, workouts; and what changed), months (each month's steps, time out, journeys, distance by person, and the last two months compared), trips (the actual journeys of the last seven days: when, from, to, how long, how long they stayed, with whom), ahead (the next seven days predicted from what each person usually does on that weekday, with how often such predictions have come true), activity (what the movement implies about health: minutes on foot, daylight, time sitting in a car, against their own usual). One section per call. Named places only, never coordinates. For any other window or a day-by-day comparison use household_daily. Read-only.",
  parameters: {
    type: 'object',
    properties: {
      section: { type: 'string', enum: [...MOVEMENT_SECTIONS], description: 'Default "summary".' },
      person: { type: 'string', description: 'For sections "person", "trips", "ahead" and "activity": their name.' },
    },
    required: [],
  },
  category: 'Family',
  toolset: 'people',
  effect: 'read',
  surfaces: ['chat', 'app'],
  handler: ownerRead('household_patterns', "The household's movement and week (/home/people)", async (args) => {
    const { householdPatternsTool } = await import('./household.server');
    return householdPatternsTool(args);
  }, '/home/people/patterns'),
});

register({
  name: 'household_daily',
  description:
    "Everyone in the household's health day by day from the SR app (the same Apple Health source for each person, John included), with the arithmetic already done: each person's value on every date, then mean, median, total, highest and lowest day, a ranking, the gap between the top two and the household average. Use it for comparisons and simple maths over any window: \"who has the most average steps over the last 6 days\", \"who slept most this week\", \"workout minutes this month\". Quote its figures rather than recomputing them. The window is London dates ending YESTERDAY (today is a part day, shown separately for steps) unless include_today is set. A missing day is not zero. Read-only.",
  parameters: {
    type: 'object',
    properties: {
      metric: { type: 'string', enum: [...DAILY_METRICS], description: 'steps (default), sleep (hours a night), workouts (minutes), resting_hr (bpm).' },
      days: { type: 'number', minimum: 1, maximum: 90, description: 'How many dates, default 7. Steps up to 90; the others up to 31.' },
      include_today: { type: 'boolean', description: "End the window today (a part day) instead of yesterday. Default false." },
      to: { type: 'string', description: 'Optional last date, YYYY-MM-DD, for a past window. Default yesterday.' },
      person: { type: 'string', description: 'Optional: one person by name. Default everyone.' },
    },
    required: [],
  },
  category: 'Family',
  toolset: 'people',
  effect: 'read',
  surfaces: ['chat', 'app'],
  handler: async (args, ctx) => {
    const refused = refuseUnlessOwner('household_daily', ctx);
    if (refused) return refused;
    try {
      const { householdDailyTool } = await import('./household-daily.server');
      const { label, text, rows } = await householdDailyTool(args ?? {});
      return { success: true, data: { label, text, rows, url: '/home/people/patterns' } };
    } catch (err) {
      return { success: false, error: `household_daily could not be read: ${err instanceof Error ? err.message : String(err)}`.slice(0, 300) };
    }
  },
});

// The owner's photo library (2026-11-01, owner: "all of that data to be
// available to jkai, including metadata of the images such as location,
// date/time"). SR-Drive owns the Immich connection and the names John gives
// the face clusters on /drive; these four relay Drive's owner-only photo lane
// (`./photos.server`). Toolset 'people', like the household's reads: who is
// in John's photos and where he was are as private as where the family is.

type PhotoRun = (args: Record<string, unknown>) => Promise<{ success: boolean; data?: unknown; error?: string }>;

function photoRead(name: string, load: () => Promise<PhotoRun>) {
  return async (args: Record<string, unknown>, ctx?: Parameters<typeof refuseUnlessOwner>[1]) => {
    const refused = refuseUnlessOwner(name, ctx);
    if (refused) return refused;
    try {
      return await (await load())(args ?? {});
    } catch (err) {
      return { success: false, error: `${name} could not be read: ${err instanceof Error ? err.message : String(err)}`.slice(0, 300) };
    }
  };
}

register({
  name: 'photo_people',
  description:
    "The people in John's photo library (faces SR-Drive's Immich has clustered, with the names John gave them on /drive): name or null for a face not yet named, how many photos, first and last seen. John sees their faces beside your reply. Use for \"who is in my photos\", \"how many photos of Sam\", \"when did I first take a photo of X\", or to check a name before photo_search. An unnamed person can still be searched by id. Read-only.",
  parameters: {
    type: 'object',
    properties: {
      filter: { type: 'string', enum: ['all', 'named', 'unnamed'], description: 'Default "all".' },
      name: { type: 'string', description: 'Optional: part of a name to find, e.g. "sam".' },
      limit: { type: 'number', minimum: 1, maximum: 200, description: 'Most people to list, default 50.' },
    },
    required: [],
  },
  category: 'Photos',
  toolset: 'people',
  effect: 'read',
  surfaces: ['chat', 'app'],
  handler: photoRead('photo_people', async () => (await import('./photos.server')).photoPeopleTool),
});

register({
  name: 'photo_search',
  description:
    "Search John's photos and videos (SR-Drive's photo library) by who is in them, where, when, what they show, or words written in them. Each result: id, taken date/time (ISO with its UTC offset), place as \"City, Country\" with lat/lon, people by name, camera; plus where and who the page adds up to. John sees the results as thumbnails beside your reply (a click opens the photo and its Drive file), so describe them by when, where and who; never paste photo links or image markdown. Combine filters freely: \"photos of Sam in Lisbon last summer\" = people [\"Sam\"], place \"Lisbon\", from/to; \"where was I on a date\" = from and to that same date, no other filter, and read the places and times; \"find the photo of the receipt\" = text_in_image \"total\" or text \"receipt\"; \"pictures of the beach\" = text \"beach\". Resolve relative dates (\"last summer\", \"in March\") to YYYY-MM-DD yourself. Newest first unless text is given (then best match), and with text there may also be `described`: photos whose written description holds every word, each with that caption — use them, they are often the best answer to \"the photo of X\". Use photo_detail for one photo's full text, faces and Drive link. Read-only.",
  parameters: {
    type: 'object',
    properties: {
      people: { type: 'array', items: { type: 'string' }, description: 'Names (or person ids from photo_people); every one must be in the photo.' },
      place: { type: 'string', description: 'City, region or country, e.g. "Lisbon" or "Portugal".' },
      from: { type: 'string', description: 'Earliest date taken, YYYY-MM-DD (inclusive).' },
      to: { type: 'string', description: 'Latest date taken, YYYY-MM-DD (inclusive).' },
      text: { type: 'string', description: 'What the photo shows, in plain words (smart search): "dog on a beach", "birthday cake", "receipt".' },
      text_in_image: { type: 'string', description: 'Words written in the image (OCR): a sign, a receipt, a document.' },
      type: { type: 'string', enum: ['photo', 'video'], description: 'Only photos or only videos. Default both.' },
      limit: { type: 'number', minimum: 1, maximum: 100, description: 'Results per page, default 25.' },
      page: { type: 'number', minimum: 1, description: 'Page of results, default 1.' },
    },
    required: [],
  },
  category: 'Photos',
  toolset: 'people',
  effect: 'read',
  surfaces: ['chat', 'app'],
  handler: photoRead('photo_search', async () => (await import('./photos.server')).photoSearchTool),
});

// The same library joined up (2026-12-24, owner: "people that were often
// together, objects, locations and memories - maybe even cross referenced with
// events in the family calendar or email", and "make sure jkai can use that").
register({
  name: 'moments_search',
  description:
    "What John and his family did, joined up: each moment is a run of photos with its date, place and the named people in it, plus what else was going on then: family calendar entries, emails about that day, Drive files, and what the photos show. Use it FIRST for questions that join those: \"when did we last go to Whitby\", \"who is Sam often with\", \"where have we been with Priya\", \"what were we doing on 3 May\", \"what was that day at the zoo\". `peopleOften` and `placesOften` count moments over everything that matched, so \"who is often with X\" is people [X] and reading peopleOften (X is in it too; leave them out), and the last time is the first moment. The calendar and email lines were matched by date and place: say \"the calendar had...\", not that it is certain. Only moments with someone named in the photos are here, so nothing found does not mean it did not happen: then try photo_search or apple_calendar_list. John sees the photos beside your reply. Resolve relative dates to YYYY-MM-DD yourself. Read-only.",
  parameters: {
    type: 'object',
    properties: {
      people: { type: 'array', items: { type: 'string' }, description: 'Names; every one must be there. A first name is enough.' },
      place: { type: 'string', description: 'City or country, or a place named in the calendar.' },
      from: { type: 'string', description: 'Earliest day, YYYY-MM-DD.' },
      to: { type: 'string', description: 'Latest day, YYYY-MM-DD.' },
      query: { type: 'string', description: 'A few plain words that must all be there: an occasion, a thing in the photos, an email subject. "birthday", "boat", "zoo tickets".' },
      limit: { type: 'number', minimum: 1, maximum: 40, description: 'Most moments to list, newest first, default 12.' },
    },
    required: [],
  },
  category: 'Photos',
  toolset: 'people',
  effect: 'read',
  surfaces: ['chat', 'app'],
  handler: photoRead('moments_search', async () => (await import('./moments.server')).momentsSearchTool),
});

register({
  name: 'photo_detail',
  description:
    "One photo or video from John's library in full, by the id photo_search returned: when (ISO with offset) and time zone, place with region and lat/lon, camera and lens, size, the people whose faces are in it (named or not), the words written in it (OCR text, e.g. a receipt's lines), `seen` (what the picture shows: a caption and the objects in it, with counts, once it has been described), and the Drive file link. Use it to read a receipt or sign, or to say exactly who is in a picture. For a video it also gives the analysis (photo_analyse_video), when there is one: each person and each piece of on-screen text once with the time ranges they appear and links to those moments. Read-only.",
  parameters: {
    type: 'object',
    properties: {
      id: { type: 'string', description: 'The photo id from photo_search.' },
    },
    required: ['id'],
  },
  category: 'Photos',
  toolset: 'people',
  effect: 'read',
  surfaces: ['chat', 'app'],
  handler: photoRead('photo_detail', async () => (await import('./photos.server')).photoDetailTool),
});

register({
  name: 'photo_stats',
  description:
    "An overview of John's photo library: how many photos and videos, named and unnamed people, the date range it covers, the places with the most photos, and whether Immich is still processing (if so, counts, faces and places are incomplete — say so). Use for \"how many photos have I got\", \"where do I take most photos\", \"is the photo library ready\". Read-only.",
  parameters: {
    type: 'object',
    properties: {
      top_places: { type: 'number', minimum: 1, maximum: 30, description: 'How many top places to list, default 10.' },
    },
    required: [],
  },
  category: 'Photos',
  toolset: 'people',
  effect: 'read',
  surfaces: ['chat', 'app'],
  handler: photoRead('photo_stats', async () => (await import('./photos.server')).photoStatsTool),
});

// Video analysis on request (2026-11-02, owner: "count a face ... one per video
// not per frame ... grouping in blocks of 10 seconds"). The one photo tool that
// changes something: 'start' queues a CPU job on SR-Drive's analyser, so it is
// a mutate (refused unattended), with no card: a long video already stops at
// Drive's own needsConfirm and the model must ask John before `confirm: true`.

register({
  name: 'photo_analyse_video',
  description:
    "Analyse one of John's videos for who appears in it and what text is shown, and when. Runs only when asked, one video at a time, and takes minutes: action 'start' (default) queues it and answers at once with its place in the queue; call again later with action 'status', or read photo_detail, which carries the results once done. Results are per person per video, not per frame: each recognised person (by the names John gave on /drive) and each distinct piece of on-screen text once, with the time ranges (m:ss, from 10-second blocks) it appears and a link that opens the video at that moment; faces with no person are only counted. Give the video id from photo_search, or describe it (text, people, place, from/to) and it is looked up among videos; if more than one matches nothing starts and the candidates come back, so ask John which. A long video needs John's yes: the answer gives its length and a processing estimate; ask him, and only after he agrees call again with confirm true. force re-analyses a video already done; 'cancel' stops a queued or running one.",
  parameters: {
    type: 'object',
    properties: {
      id: { type: 'string', description: 'The video id from photo_search. Or leave it out and describe the video below.' },
      action: { type: 'string', enum: ['start', 'status', 'cancel'], description: 'Default "start" (queue the analysis). "status" reads progress or results; "cancel" stops it.' },
      text: { type: 'string', description: 'Without an id: what the video shows, in plain words, e.g. "cutting the birthday cake".' },
      people: { type: 'array', items: { type: 'string' }, description: 'Without an id: names who must be in the video.' },
      place: { type: 'string', description: 'Without an id: city, region or country.' },
      from: { type: 'string', description: 'Without an id: earliest date taken, YYYY-MM-DD.' },
      to: { type: 'string', description: 'Without an id: latest date taken, YYYY-MM-DD.' },
      confirm: { type: 'boolean', description: 'True only after John has agreed to analyse a long video (the answer asked for it).' },
      force: { type: 'boolean', description: 'True to re-analyse a video already analysed (replaces the old result).' },
    },
    required: [],
  },
  category: 'Photos',
  toolset: 'people',
  effect: 'mutate',
  confirm: 'never',
  surfaces: ['chat', 'app'],
  handler: photoRead('photo_analyse_video', async () => (await import('./photo-video.server')).photoAnalyseVideoTool),
});
