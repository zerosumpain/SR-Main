// routes.ts — every route the three subjects own, and which page of the study accounts for it.
//
// The copy maps elsewhere are keyed by the features' types, so a new STAGE fails the type
// check. A new CAPABILITY usually doesn't add a stage — it adds a route. "Do it for me"
// arrived as one POST under /api/native/daydream with every stage list unchanged, and the
// study went on describing a daydream that could only suggest. So this ledger is keyed by
// route path instead, and the drift test holds it to the build's own route manifest: a route
// in scope with no entry fails, an entry whose route is gone fails, and an entry pointing at
// a page the study no longer has fails.
//
// Each entry either names the leaf that explains it, with one plain line saying what it's
// for, or is hidden with the reason it stays off a public page. Words only, no figures —
// the explainer-copy rule applies here too. The pages render this list with the methods the
// manifest reports, so what the study shows is what the deployed build actually serves.

import type { PartId } from './nav';

/** Which routes belong to the study's three subjects. Anything matching must be in the ledger. */
export const ROUTE_SCOPE =
  /^\/(jkai\/(daydreams|develop|codegraph)|releases\/(work|ideas)|api\/(pull-requests|site-queue)|api\/daydream|api\/native|api\/platform\/(daydream|backlog)|api\/jkai\/codegraph)(\/|$)/;

/** Who can reach a route. Shown as a label; none of these are linked from the public study. */
export type Who = 'owner' | 'members' | 'phone' | 'service';

export const WHO_LABEL: Record<Who, string> = {
  owner: 'Owner only',
  members: 'Owner and invited members',
  phone: 'Paired phone',
  service: 'Service to service',
};

export type LeafRef = `${PartId}/${string}`;

export type LedgerEntry = { leaf: LeafRef; who: Who; what: string } | { hidden: string };

const owner = (leaf: LeafRef, what: string): LedgerEntry => ({ leaf, who: 'owner', what });
const members = (leaf: LeafRef, what: string): LedgerEntry => ({ leaf, who: 'members', what });
const phone = (leaf: LeafRef, what: string): LedgerEntry => ({ leaf, who: 'phone', what });
const service = (leaf: LeafRef, what: string): LedgerEntry => ({ leaf, who: 'service', what });

export const ROUTE_LEDGER: Record<string, LedgerEntry> = {
  // ── Daydream ─────────────────────────────────────────────────────────────────────────────
  '/jkai/daydreams': owner('daydream/inbox', 'The Inbox: every note as a decision, with whose move it is'),
  '/jkai/daydreams/impact': members('daydream/impact', 'What came of the notes: everything they led to, and whether it helped. Members see the totals only'),
  '/jkai/daydreams/working': owner('daydream/inbox', 'What is being looked at, how it is ranked against everything else waiting, and why each thing was kept or passed over'),
  '/jkai/daydreams/working/now': owner('daydream/inbox', 'What is on the table this minute, for that page to ask again'),
  '/jkai/daydreams/schedule': owner('daydream/inbox', 'When it looks: the day hour by hour, what sets a look off, and the switches for each'),
  '/jkai/daydreams/mail': owner('daydream/inbox', 'What needs doing from my mail, calendar and documents, read as extracted facts and never the messages'),
  '/jkai/daydreams/watches': owner('daydream/inbox', 'The few things worth interrupting me for'),
  '/jkai/daydreams/briefing': owner('daydream/inbox', 'The morning briefing’s daydream section and where it reads from'),
  '/jkai/daydreams/briefing/[day]': owner('daydream/inbox', 'One morning’s briefing, the page the morning message links to'),
  '/api/daydream/thoughts': owner('daydream/inbox', 'My verdicts and rulings on notes, and the on and off switch'),
  '/api/daydream/feedback': owner('daydream/inbox', 'The one-tap replies on a notification'),
  '/api/daydream/commissions': owner('daydream/inbox', 'Ask for a double-check, approve it, or call it off'),
  '/api/daydream/notes': members('daydream/questions', 'The notebook a cycle may read, and a review run by hand'),
  '/api/daydream/notes/audio': owner('daydream/questions', 'A spoken note, stored and transcribed into the notebook'),
  '/api/daydream/notes/audio/[id]': members('daydream/questions', 'Play back or delete one spoken note'),
  '/api/platform/daydream/briefing': service('daydream/inbox', 'Yesterday’s notes, handed to the workflow that sends the morning briefing'),
  '/api/daydream/observe': { hidden: 'Feeds the household location trail. Location stays off the public study.' },
  '/api/daydream/backfill': { hidden: 'A manual maintenance pull of the location trail, not a feature.' },

  // ── Build ────────────────────────────────────────────────────────────────────────────────
  '/releases/work': owner('build/develop', 'On the way: ask for a change, and follow it until it is live'),
  '/api/pull-requests': owner('build/develop', 'Everything open across the repositories, and where each has got to'),
  '/api/pull-requests/ask': owner('build/develop', 'Ask for a change, which joins the queue'),
  '/api/pull-requests/answer': owner('build/develop', 'My answer on something ready to test: it is good, or send it back'),
  '/api/site-queue': service('build/develop', 'Where a Claude Code session reads the queue and says how far it has got'),
  '/releases/ideas': owner('build/backlog', 'Every idea waiting for my answer, and how each page, app and service has been this month'),
  '/releases/ideas/[slug]': owner('build/backlog', 'One idea, from who suggested it to whether it worked'),
  '/api/pull-requests/idea': owner('build/backlog', 'My yes, no or not now on an idea, or a note for whoever builds it'),
  '/jkai/develop/improvement': members('build/backlog', 'The nightly run, from ideas in to notes out'),
  '/jkai/develop/doctor': owner('build/backlog', 'The workflow doctor’s findings, read from the workflows service'),
  '/api/platform/backlog/intake': service('build/backlog', 'The backlog’s one door for findings from other services'),
  '/jkai/codegraph': owner('build/codegraph', 'The build-history map'),
  '/jkai/codegraph/ask': owner('build/codegraph', 'Run a codegraph query by hand and see exactly what a build would be handed'),
  '/jkai/codegraph/relevance': owner('build/codegraph', 'What would be served to a build, and why'),
  '/jkai/codegraph/review': owner('build/codegraph', 'Review lessons, and retire the wrong ones with a reason'),
  '/jkai/codegraph/serves': owner('build/codegraph', 'The record of what was actually served and used'),
  '/jkai/codegraph/sources': members('build/codegraph', 'Where the graph’s knowledge came from'),
  '/jkai/codegraph/improvement': members('build/codegraph', 'How the graph’s advice is being assessed'),
  '/api/jkai/codegraph/query': service('build/codegraph', 'Run one codegraph query, for a running build or for me'),
  '/api/jkai/codegraph/ingest': service('build/codegraph', 'Receive graph units extracted from past build transcripts'),
  '/api/jkai/codegraph/network': owner('build/codegraph', 'The graph, shaped for drawing'),
  '/api/jkai/codegraph/node/[id]': owner('build/codegraph', 'Everything recorded against one file'),

  // ── The app's doorway ────────────────────────────────────────────────────────────────────
  '/api/native/pair': phone('app/api', 'Swap a one-time code for this phone’s key'),
  '/api/native/me': phone('app/api', 'Is this phone’s key still good, and what may it show'),
  '/api/native/session': phone('app/api', 'Sign this phone out'),
  '/api/native/app-release': phone('app/api', 'Choose which app build the family get, from the owner’s phone'),
  '/api/native/app-update': phone('app/api', 'Is a newer copy of the app ready, for a phone that installed it from /app'),
  '/api/native/register': phone('app/api', 'Withdraw a request to join'),
  '/api/native/register/apple': phone('app/api', 'Ask to join with Sign in with Apple'),
  '/api/native/account': phone('app/privacy', 'Delete my account and its data from the phone'),
  '/api/native/push': phone('app/api', 'Register this phone for notifications'),
  '/api/native/presence': phone('app/api', 'Register the key my phone signs a yes with, once it has seen my face'),
  '/api/native/notifications': phone('app/api', 'What the phone hasn’t raised yet, and the inbox'),
  '/api/native/notifications/routes': phone('app/api', 'Where each kind of notification goes'),
  '/api/native/today': phone('app/surfaces', 'The first screen, in one request'),
  '/api/native/waiting': phone('app/surfaces', 'Everything waiting on me, in one list with the answers each takes'),
  '/api/native/waiting/answer': phone('app/api', 'My answer to one of them, with Face ID where it spends money'),
  '/api/native/connections': phone('app/api', 'Which accounts need signing in again, and how each is put right'),
  '/api/native/keys': phone('app/api', 'Take a key or password I typed into the private form, once my phone has seen my face'),
  '/api/native/companion-pair': phone('app/privacy', 'Pair the background companion that collects health and location'),
  '/api/native/companion-policy': service('app/privacy', 'What the companion is currently allowed to collect'),
  '/api/native/chat/conversations': phone('app/api', 'The thread list, and its search'),
  '/api/native/chat/conversations/[id]': phone('app/api', 'Rename, pin or remove a thread'),
  '/api/native/chat/conversations/[id]/messages': phone('app/api', 'One thread’s history, a page at a time'),
  '/api/native/chat/conversations/[id]/model': phone('app/api', 'What a thread runs on, and what it may switch to'),
  '/api/native/chat/attachments': phone('app/api', 'Send a photo or a document into chat'),
  '/api/native/chat/attachments/[id]': phone('app/api', 'Show an attachment in the transcript'),
  '/api/native/news': phone('app/api', 'The news desk, sized for a phone'),
  '/api/native/news/actions': phone('app/api', 'Favourite, keep, note or research a story'),
  '/api/native/news/story/[source]/[id]': phone('app/api', 'Read one story'),
  '/api/native/briefing': phone('daydream/inbox', 'The Morning report: one day’s briefing with its factor cards'),
  '/api/native/daydream': phone('daydream/inbox', 'Daydream notes on the phone, including the Health tab’s strip'),
  '/api/native/daydream/feedback': phone('daydream/inbox', 'Rate a note, or rule it right or wrong with a reason'),
  '/api/native/daydream/act': phone('daydream/inbox', 'Do it for me: carry out a note’s step, or take it back'),
  '/api/native/daydream/follow': phone('daydream/inbox', 'Take it further: research, the backlog, a prototype, a watch, a message, a Home Assistant refresh'),
  '/api/native/daydream/commissions': phone('daydream/inbox', 'Ask for and follow a double-check from the phone'),
  '/api/native/daydream/solve': phone('daydream/inbox', 'A note’s solution in one press — track it, turn it off, open it, build it, watch for it — or take it back'),
  '/api/native/daydream/shelf': phone('daydream/inbox', 'File a note past its date, or keep it a fortnight longer'),
  '/api/native/health/hub': phone('app/api', 'Everything the health page concludes, for the phone'),
  '/api/native/health/measures': phone('app/api', 'Where every measure stands, and what goes with what'),
  '/api/native/health/measures/[key]': phone('app/api', 'One measure: lately, the long view, what goes with it and what is ahead'),
  '/api/native/health/training': phone('app/api', 'The year’s outings taken together'),
  '/api/native/health/summary': phone('app/surfaces', 'The health figures the widgets and the watch show'),
  '/api/native/health/activities': phone('app/api', 'Outings, newest first'),
  '/api/native/health/activities/[id]': phone('app/api', 'One outing: route, heart rate, splits and segments'),
  '/api/native/health/activities/[id]/beside': phone('app/api', 'One outing beside the ones like it'),
  '/api/native/health/recordings': phone('app/api', 'Save a walk recorded on the phone, even after no signal'),
  '/api/native/health/routes': phone('app/api', 'Saved routes, and saving a new one'),
  '/api/native/health/routes/[id]': phone('app/api', 'One route kept on the phone so it can be followed offline'),
  '/api/native/health/routes/plan': phone('app/api', 'Plan a route to a distance and a sport'),
  '/api/native/health/routes/interpret': phone('app/api', 'Turn a sentence into a route plan’s settings'),
  '/api/native/health/routes/discover': phone('app/api', 'Published routes nearby, ready to save'),
  '/api/native/health/segments': phone('app/api', 'The stretches I keep coming back to'),
  '/api/native/health/segments/[id]': phone('app/api', 'One stretch and its best effort'),
  '/api/native/health/segments/overview': phone('app/api', 'Which way the stretches are going, and when the bests came'),
  '/api/native/health/segments/[id]/trend': phone('app/api', 'One stretch over time, and a likely time next'),
  '/api/native/route-session': phone('app/surfaces', 'Track me live: share a walk with the family'),
  '/api/native/route-session/[id]': phone('app/surfaces', 'Follow one shared walk on a map'),
  '/api/native/route-session/[id]/fixes': phone('app/api', 'The walker’s phone sending its position'),
  '/api/native/route-session/[id]/end': phone('app/api', 'End a shared walk and stop its link'),
  '/api/native/route-gifts': phone('app/api', 'Send a route to someone in the family'),
  '/api/native/route-gifts/[id]': phone('app/api', 'Put a received route away'),
  '/api/native/keynote': phone('app/surfaces', 'Keynote mode: the talk you are giving in Casebook, its notes, and Next and Back'),
  '/api/native/drive': phone('app/surfaces', 'Drive: your own files, which nobody else sees, and the family’s shared folder'),
  '/api/native/drive/files': phone('app/api', 'Add a photo or a file to your own space or the shared folder'),
  '/api/native/drive/files/[id]': phone('app/api', 'Open, rename, move or delete one file in Drive'),
  '/api/native/drive/files/[id]/meta': phone('app/api', 'A file’s details in Drive, and what jkai found in it'),
  '/api/native/drive/files/[id]/preview': phone('app/api', 'A small picture of a photo in Drive, for the grid and the viewer'),
  '/api/native/drive/files/[id]/analyse': phone('app/api', 'Ask jkai to summarise one of your files'),
  '/api/native/drive/files/[id]/intel': phone('app/api', 'Pick out the people, places and things in one of your files'),
  '/api/native/drive/search': phone('app/api', 'Find a file in Drive by name, or by what it says'),
  '/api/native/drive/folders': phone('app/api', 'Make or remove a folder in Drive'),
  '/api/native/drive/have': phone('app/api', 'Ask Drive which of the phone’s photos it already holds, so photo sync sends only the rest'),
  '/api/native/drive/photos/search': phone('app/api', 'Search your photos by what is in them, the words in them, who, where and when'),
  '/api/native/drive/photos/people': phone('app/api', 'The faces in your photos, to pick people for a photo search'),
  '/api/native/drive/photos/thumb/[id]': phone('app/api', 'One photo’s thumbnail or larger preview for the photo search'),
  '/api/native/drive/photos/face/[id]': phone('app/api', 'One person’s face for the photo search’s people picker'),
  '/api/native/drive/uploads': phone('app/api', 'Start sending a big video or photo to Drive, a piece at a time'),
  '/api/native/drive/uploads/[id]': phone('app/api', 'Send the next piece of a big upload, see how far it got, or give up on it'),
  '/api/native/drive/uploads/[id]/complete': phone('app/api', 'Finish a big upload: Drive checks it arrived whole and files it'),
  '/api/native/family/forecast': phone('app/api', 'Where each person is likely to be next'),
  '/api/native/family/steps': phone('app/surfaces', 'Today’s family steps board, also on a widget'),
  '/api/native/family/steps/ask': phone('app/api', 'Quietly wake the family’s phones for fresh counts when the board opens'),
  '/api/native/family/landgrab': phone('app/surfaces', 'Landgrab ground won and lost each week, beside the steps board'),
  '/api/native/family/landgrab/changes': phone('app/api', 'The map of a week’s Landgrab: what changed hands, and the outing that took it'),
  '/api/native/family/landgrab/explored': phone('app/surfaces', 'Everything the family has explored, all time, as one: the totals and a solid map'),
  '/api/native/family/tasks': phone('app/surfaces', 'The family task list, also on a widget'),
  '/api/native/family/tasks/[id]': phone('app/api', 'Tick off, confirm or send back a task'),
  '/api/native/family/alarm': phone('app/surfaces', 'Raise the alarm on every other family phone'),
  '/api/native/family/alarm/cancel': phone('app/surfaces', 'Stand an alarm down'),
  '/api/native/family/forecast/feedback': phone('app/api', 'Say a forecast next move is wrong, so it learns'),
  '/api/native/family/forecast/history': phone('app/api', 'One person’s past moves: where, when, how long, and leaving on time'),
  '/api/native/family/movement': phone('app/api', 'Your walking: pace, the journeys you repeat and how you get about'),
  '/api/native/family/hold': { hidden: 'A private setting on the owner’s own phone; it is not described anywhere public.' },
  '/api/native/family/messages': phone('app/surfaces', 'msg family: one line pushed to every other family phone'),
  '/api/native/family/messages/[id]': phone('app/api', 'Take back a family message, or a reply, that you sent'),
  '/api/native/family/messages/[id]/replies': phone('app/api', 'Answer a family message with an emoji or a line'),
  '/api/native/family/photos': phone('app/api', 'Who in the family has set a photo of themselves'),
  '/api/native/family/photos/[id]': phone('app/api', 'One family member’s photo, shown in place of their initials'),
  '/api/native/family/photo': phone('app/api', 'Set or clear your own photo for the family’s phones'),
  '/api/native/family/backlog': phone('app/surfaces', 'The family backlog: links, videos and ideas shared from any app'),
  '/api/native/family/backlog/[id]': phone('app/api', 'Mark a backlog item watched, not for us, back on the list, or a task'),
  '/api/native/family/backlog/[id]/cast': phone('app/api', 'Get a backlog video ready to play on the TV'),
  '/api/native/family/backlog/[id]/reaction': phone('app/api', 'Answer a backlog item with an emoji'),
  '/api/native/family/backlog/digest': phone('app/api', "Turn the backlog's evening round-up on or off"),
  '/api/native/trips': phone('app/api', 'The trips I have planned on the site'),
  '/api/native/trips/[id]': phone('app/api', 'One trip, its plan and each day’s travel times, to carry offline'),
  '/api/native/trips/[id]/converse': phone('app/api', 'Edit plan: talk the trip over with the planner, which changes it'),
  '/api/native/trips/[id]/ideas': phone('app/api', 'Ideas for an open slot, each checked against the day before it is offered'),
  '/api/native/trips/[id]/route': phone('app/api', 'A route for any way of getting there — walk, taxi or public transport'),
  '/api/native/trips/[id]/suggestions': phone('app/api', 'A family member suggests something for a slot of a trip'),
  '/api/native/trips/[id]/suggestions/[sid]': phone('app/api', 'A parent approves or rejects a suggestion; whoever made it can withdraw it'),
  '/api/native/trips/[id]/events': phone('app/api', 'What happened on the day: arrived, skipped, a new plan for today'),
  '/api/native/trips/[id]/replan': phone('app/api', 'Running late: up to three ways to re-plan the rest of the day'),
  '/api/native/captures': phone('app/api', 'Start a capture from the phone, and the list of them'),
  '/api/native/captures/[id]': phone('app/api', 'One capture: its words, speakers and follow-ups; confirm a speaker, or delete it and its graph'),
  '/api/native/captures/[id]/audio': phone('app/api', 'A capture’s recording, uploaded as it is and played back'),
  '/api/native/captures/[id]/screen': phone('app/api', 'The screenshot taken at the press, unless the app was on the deny list'),
  '/api/native/captures/[id]/actions/[actionId]': phone('app/api', 'Approve or dismiss one follow-up; approving runs it'),
  '/api/native/captures/search': phone('app/api', 'Search my captures and what was graphed from them, and nobody else’s'),
  '/api/native/captures/entities/[entityId]': phone('app/api', 'One person or thing from my captures, and what surrounds it'),
  '/api/native/trips/jobs/[jobId]': phone('app/api', 'How a slow planner call is getting on — ideas, a reply, a new trip, the research — and Cancel'),
  '/api/native/trips/[id]/decisions': phone('app/api', 'What the planner knows and where each fact came from, and the changes and questions waiting'),
  '/api/native/trips/[id]/proposals': phone('app/api', 'Alternatives for a stop, a free part of a day or a whole day, checked against the plan first'),
  '/api/native/trips/[id]/proposals/[pid]': phone('app/api', 'Use a proposed change, or turn it down and say why'),
  '/api/native/trips/[id]/undo': phone('app/api', 'Undo the last change to a trip, or go back to an earlier version'),
  '/api/native/trips/[id]/versions': phone('app/api', 'Every version of a trip’s plan, and which can be restored'),
  '/api/native/trips/[id]/brief': phone('app/api', 'Correct the trip’s facts directly: dates, who, pace, where you are staying'),
  '/api/native/trips/[id]/pack': phone('app/api', 'The trip’s research pack: places, places to eat, and what is on during the dates'),
  '/api/native/trips/[id]/questions/[qid]': phone('app/api', 'Answer a quick question about a trip with a tap, or vote on a family one'),
  '/api/native/trips/[id]/question-pushes': phone('app/api', 'Turn a trip’s quick-question notifications on or off for yourself'),
  '/api/native/trips/notes': phone('app/api', 'What the owner’s notes already hold for a trip being started: flights, the stay, a booked tour'),
  '/api/native/games': phone('app/surfaces', 'The games lobby: who to invite and what I’m in'),
  '/api/native/games/[id]': phone('app/api', 'One game room, and making a move'),
  '/api/native/games/[id]/stream': phone('app/api', 'A game room, live'),
  '/api/native/games/leaderboard': phone('app/api', 'The family’s games boards'),
  '/api/native/games/offline-results': phone('app/api', 'Games played with no internet, filed when the phone is back online'),
  '/api/native/games/suggestions': phone('app/api', 'Games the family would like to see one day'),
  '/api/native/games/party/[code]/join': phone('app/api', 'Sitting down at a TV party from its QR code'),
  '/api/native/wildmind': phone('app/surfaces', 'The Wildmind valley, its people and their family tree, drawn natively'),
  '/api/native/wildmind/talk': phone('app/surfaces', 'What the Wildmind people said, thought and wrote, newest first'),
  '/api/native/wildmind/chronicle': phone('app/surfaces', 'One Wildmind life so far: its timeline, its diary and where it stands now'),
  '/api/native/wildmind/stats': phone('app/surfaces', 'How the Wildmind people are doing: what each has left, how today is going, and every life before this one'),
  '/api/native/wildmind/inventions': phone('app/surfaces', 'Everything invented in the valley, by the problem each answers, and the ideas the referee refused'),
  '/api/native/wildmind/invention': phone('app/surfaces', 'One invention explained: the need, how it works, what it is made from and what it changed'),
  '/api/native/wildmind/pictures': phone('app/api', 'Still pictures of what they invented, drawn from the valley’s own models'),
  '/api/native/wildmind/whispers': phone('app/api', 'Whether JKai has heard a whisper yet, and what he thought next'),
  '/api/native/wildmind/whisper': phone('app/api', 'Whisper a thought to JKai from the phone'),
  '/api/native/wildmind/web-session': phone('app/api', 'Sign the phone’s web view in to the Wildmind valley, to walk the world itself'),
  '/api/native/review-demo': { hidden: 'Exists only for the App Store’s reviewers, so they never see real family data.' },
};

/** Every ledger entry the study shows, keyed by path. */
export const shownRoutes = () =>
  Object.entries(ROUTE_LEDGER).flatMap(([path, e]) => ('leaf' in e ? [{ path, ...e }] : []));
