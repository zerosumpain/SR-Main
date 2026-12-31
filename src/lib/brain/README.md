# jkai's mind

Daydream, plans, chat and research are one mind with one home. This folder holds what it is working towards, what it may
do, what it did, and the one view of all that. Thinking happens in the daydream engine here and in SR-Jkai-Core's
`jkai_think`; **doing happens only here**, in Main's worker, through `executeTool`.

## Rules nothing here may break

1. **His sentence is his.** `jkai_ambition.words` is written from what he typed or said, letter for letter. No model writes,
   tidies or suggests it. What jkai noticed is evidence and a question.
2. **Permission is for an exact thing.** A step carries its tool and its arguments, hashed when he approves, or tight limits
   every argument must sit inside. Never a list of tool names.
3. **A use is spent before the tool runs.** One that may have happened is `unsure`: shown to him, never tried again.
4. **Silence is never a yes.** Nothing that waits for him goes ahead because time passed.
5. **Never in a plan, whatever he approved:** unlocking or opening anything, passwords and keys, making or changing tools,
   commissioning a build except through the queue's own ports, answering a workflow's question, approving a plan.
6. **Messaging a person, spending, deleting for good and publishing are fixed steps**: the exact words, person, sum or file are
   on the card. If they are written later, the plan stops and asks then.
   In a plan each of them waits for his own press, whatever he asked for in a chat.
7. **No single run holds all three** of a stranger's words, his private things, and the power to act or send. A model that has
   read either of the first two may propose a step. Code, not a model, carries it out.
8. **Done means seen.** A step is done when code has looked at the world and it is so. Otherwise it is `unsure`.
9. **One list needs him.** An offered plan and an ambition's question are rows on `$lib/today/waiting`, kinds `proposal` and
   `ambition` (the kind `plan` belongs to a chat turn that stopped).
10. **Hold means hold.** `jkai.hold` is read from the table, never from a cache, by everything that claims work. The old
    daydream switch (`daydream.enabled`) is the same switch: off there reads as held.
11. **An outside question holds nothing of his.** Only `under.outside` goes to a search or a research run, through `forOutside`.
12. **A run is written when it begins.** An empty pass leaves no row.
13. **Family movement history is never touched here.**
14. Plain words in every title, line and error. He reads them.

## Tables (`scripts/migrations/2026-12-30-jkai-brain.sql`)

| Table | Holds |
|---|---|
| `jkai_ambition`, `jkai_ambition_log` | his sentence, what jkai keeps under it, and everything that happened for it |
| `jkai_plan`, `jkai_plan_step` | work that carries on after he leaves, and each step's permission, state and proof |
| `jkai_act` | every change made through a tool, written before and after |
| `jkai_run` | every piece of work from when it began (SR-Jkai-Core writes its own thinking here) |
| `daydream_thoughts.ambition_id` | which ambition a note serves |

## Who provides what

Signatures are the contract between modules. Change one only by changing this file too.

```ts
// types.ts (pure; the same file is in SR-Jkai-Core)          processes.ts (pure): the catalogue
processOf(name: string): ProcessDef | null;  PROCESSES: readonly ProcessDef[]
interface ProcessDef { id: string; station: Station; label: string; what: string; jobs: readonly string[] }   // heartbeat names, or 'core:think'

// hold.server.ts
isHeld(): Promise<boolean>;  setHold(on: boolean, by: string): Promise<{ on: boolean; at: string }>

// runs.server.ts
beginRun(o: { process: string; title: string; ambitionId?: string; planId?: string; trigger?: 'clock'|'event'|'him'|'jkai'; steps?: number }): Promise<string>
stepRun(id, o: { detail?: string; stepNo?: number; steps?: number }): Promise<void>       // also keeps it alive
endRun(id, o: { state?: 'done'|'failed'|'stopped'|'waiting'; detail?: string; made?: Made[]; error?: string }): Promise<void>
withRun<T>(o, work: (run: { id, step }) => Promise<T>, came: (t: T) => EndOf): Promise<T>     // a failure ends it too
// A record of work must never stop the work: these log and carry on when the table cannot be written.

// acts.server.ts      executeTool calls these for every call that is not a plain read
beginAct(o: { tool; effect; principal; args; ctx }): Promise<number | null>;  endAct(id, o: { ok; said; undo? }): Promise<void>
runUndoWith(run)    // the tool registry hands this over when it loads: nothing in this folder imports the registry
takeBack(actId: number): Promise<{ ok: true; said: string } | { ok: false; reason: string }>   // he pressed Undo
// undo.ts (pure)
undoFor(tool: string, args, result): { tool: string; args: Record<string, unknown>; label: string } | null
// serious.ts (pure)
seriousOf(tool: string, args, effect?): Serious | null;   // pass callTier's effect so an unplaced destructive tool counts
neverInAPlan(tool: string, args): boolean;  exactFor(tool, args): Array<{ label; value }>

// ambitions.ts (pure), ambitions.server.ts
sayAmbition(words: string, o: { thread?: string }): Promise<Ambition>;  rewordAmbition(id, words);  setAmbitionState(id, state)
answerAsk(id, askId, text);  setMay(id, standingId, on);  listAmbitions(o?: { states? });  logAmbition(id, kind, text, ref?);  loadAmbitionPage(id)
askForLook(id, now?)                                 // something came of a plan: soon, never sooner than six hours after the last look
dueAmbition(now): Promise<Ambition | null>;  ambitionLines(): Promise<string>     // one line each, for any private prompt
activeNow(): Promise<Ambition[]>                     // for an engine: soft, and none means everything runs as before
// serves.ts (pure)   whether a note or an email is about one, and the question a model is asked about it
servedBy(claimedId, citedText, aims): string | null;  movesPrompt(note, aims): string;  readMoves(reply, aims)
// roundup.ts (pure), roundup.server.ts   Sunday's one message, and the view's "since you last looked" and "held" lines
// look.server.ts
lookAt(ambition, now): Promise<LookResult>           // one look: evidence, `now` rewritten, a question closed or opened, perhaps a plan
// notes.ts (pure), notes.server.ts   one note's page and the round-up's; a note about anybody but him is not there
loadNotePage(id): Promise<NotePage | null>;  loadRoundUpPage(): Promise<RoundUpPage | null>
pressNote(id, op): Promise<{ ok: true; page } | { ok: false; reason; calendars? }>   // the functions the note's card calls
// moved.ts (pure)      where the old daydream pages went, once `jkai.moved` is on
movedTo(url): string | null;  movedTabs(tabs)
// noticed.server.ts
noticed(): Promise<Array<{ text; href }>>            // what he keeps asking about, counted from his own threads. No model.

// plans.ts (pure), plans.server.ts
offerPlan(o: OfferPlan): Promise<PlanView>;  approvePlan(id, version, approval);  declinePlan(id);  stopPlan(id);  loadPlan(id);  openPlans()
approveStep(id, version, step, approval);  answerStep(id, step, text, version?)   // his yes to one step's words; his answer to its question
// reads.ts (pure)      whose words each read brings back;  proof.ts   how code looks afterwards. An act with no look there cannot be in a plan
readsPrivate(tool): boolean;  readsStrangers(tool): boolean;  canProve(tool, args?): boolean;  prove(tool, args, result, read): Promise<Proof>
// grant.server.ts     the only road from a plan to a tool
spendGrant(g: PlanGrant, call: { tool; args; tier }): Promise<{ ok: true } | { ok: false; why: string }>
// runner.server.ts    in Main's worker, called by the `jkai-plans` heartbeat
runDueSteps(now: Date, o?: { startFor?: number }): Promise<{ done; waiting; failed; unsure }>

// view.server.ts, factory.server.ts, headline.ts (pure)
loadBrain(sections: readonly BrainSection[], outside?): Promise<Partial<BrainView>>   // a section that cannot be read is null, never an error for the rest
// `outside` = { needs, left } from `$lib/today/brain-outside.server`: the one list may read this folder, so this folder never reads it

// research.server.ts   the ONE file that knows the research engine ($lib/research). A look asks for a run once a week at most and reads it when it is back.
startResearch(o: { ambitionId; outside: string }): Promise<string | null>;  researchFor(ambitionId): Promise<ResearchState[]>
// outside.ts (pure)    what may leave the house; outside.server.ts reads the names (`his(): Promise<His>`), and throws when it cannot
forOutside(text: string, his: His, o?: { max?; budget? }): string
```

## Ways in

| Route | Who | What |
|---|---|---|
| `GET /api/platform/jkai/brain?sections=` | SR-Jkai-Core, service token | the view, for the page. `?ambition=<id>` answers that one's `AmbitionPage` instead, `?note=<id>` a `NotePage`, `?roundup=1` the `RoundUpPage` (`at: null` when there has been none), `?acts=1` what was done, `?names=1` the names Core must take out of anything it looks up |
| `GET /api/brain?sections=` | John, in the browser | the same, for keeping it fresh. `&seen=1` notes that he is looking |
| `GET /api/brain/ambitions/<id>` | John, in the browser | one ambition, whole |
| `GET /api/brain/notes/<id>` | John, in the browser | one note's `NotePage` |
| `POST /api/brain/notes/<id>` | John | `do`, `undo`, `useful`, `no`, `never`, `allow` (takes `never` back) |
| `GET /api/brain/roundup` | John, in the browser | the last `RoundUpPage`, and what is held for the next |
| `POST /api/brain/ambitions` | John | `say`, `reword`, `rest`, `wake`, `met`, `drop`, `answer`, `may` |
| `POST /api/brain/plans` | John | `do`, `notnow`, `change`, `stop` |
| `GET /api/brain/acts` | John, in the browser | what was done lately, each with its way back |
| `POST /api/brain/acts` | John | `undo` |
| `POST /api/brain/parts` | John | `retry` or `resume` a stuck part of the Factory |
| `POST /api/brain/hold` | John | `{ on }` |

What each takes and answers. A failure is `{ error }` in his words, 400 for a bad request, 404 gone, 409 changed since he read it.

```ts
POST /api/brain/ambitions
  { op: 'say', words, thread? }                       → { ok, ambition: AmbitionView }
  { op: 'reword', id, words }   { op: 'rest' | 'wake' | 'met' | 'drop', id }   { op: 'look', id }   // look at it now
  { op: 'answer', id, ask, text }   { op: 'may', id, standing, on }   { op: 'outside', id, text }
                                                      → { ok, ambition }
GET  /api/brain/ambitions/<id>                        → AmbitionPage
POST /api/brain/plans
  { op: 'do', id, version, step? }                    // `step`: a yes to that one step's exact words, when the plan stopped for it
  { op: 'notnow' | 'stop', id, version }   { op: 'answer', id, step, text }
                                                      → { ok, plan: PlanView }
  { op: 'change', id, version, text? }                → { ok, plan, ask }   // `ask`: what to say to jkai in Talk about it
POST /api/brain/acts   { op: 'undo', id }             → { ok, message }
GET  /api/brain/notes/<id>                            → NotePage
POST /api/brain/notes/<id>  { op }                    → { ok, page: NotePage }
                                                      // refused: 409 { error, calendars? }. A calendar is chosen as on the card (`act_calendar`)
GET  /api/brain/roundup                               → RoundUpPage
POST /api/brain/hold   { on }                         → { on, at }
```

On the one list a plan is `prop:<id>` (part `now` once it has stopped part way, `due` or `later` when offered) and an ambition's
question is `amb:<id>:<ask>`. Their answers go through the same functions the routes call.

## How a look goes

Three separate calls, so that rule 7 holds. Before the first, while there is no question for the web, a small one more (`frame`) is
given only what he has said, and answers with that question and how it will be known: so the first look already looks outside and reads the
figure. **Inside**: his own things, read-only tools, no web, with his diary laid out by code. **Outside**, only when the
ambition has an outside question that this look needs, and always the first time there is one: the web, and nothing but that question. **Settle**: no tools; it is given
what the first two wrote and answers with a new `now`, questions closed, at most one new question, perhaps one plan. Code
checks all of it before a word is kept. The plan has to do something (at least one `act`; one that only asks is put to him as the question), and
a diary entry goes in the calendar he chose for jkai's, never one the model named. Settle, and what a plan thinks or writes, run on the model for real work (`resolveChatWorkModel`); the
rest on the daydream model. A look costs about a third of a lead (aim: 100,000 weighed tokens).

Four thinking slots in five go to the ambition whose look is due. The fifth stays open, so he can still be surprised. With no
ambition said, everything runs as it did before.

It speaks up at once only when waiting would cost him something (`daydream/think/ring.ts`, `cannotWait`). A look does so only for
an offer or a date it read outside that runs out before Sunday, and the push does not say what or for which ambition. Everything else is held
for one round-up on Sunday, shown on `/jkai/daydreams`.

The setting `jkai.moved` (boolean, absent = off) sends the old pages to their new homes in jkai (`moved.ts`). The Mail
room, Watches, Briefing and What came of it stay. While an ambition is on, the mail and what-goes-together looks run half
as often, to pay for the looks; mail with a date close keeps the full pace.

## A look's plan, and what becomes of it

`settle.ts` says which acts a look may offer (`PLAN_TOOLS`), what a plan may read on the way (`PLAN_READS`), and that an email is
always written when the plan gets there (`PLAN_LATER`). The look then calls `offerPlan` like anybody else, with `origin.look` set to
its own run: that counts as having read everything. One open plan at a time for each ambition.

What he may let it do without asking is `STANDARD_MAY` in `ambitions.ts`, off until he turns it on. A plan starts by itself only when
every step is one of those, or changes nothing. Two of them taken back turns it off again (`noteTakenBack`).

Every answer of his to a plan, every change it makes and how it ended go in the ambition's record, and the end asks for another look.
A yes, an answer or a stop ends the silence. "Not now", and an offer nobody answered, are each one more thing left alone.
Silence is counted a round-up at a time (`leftAlone`): two Sundays left alone halve the looks, four rest it and ask him once.

Resting, meeting or dropping an ambition stops its plans with it, whatever state they are in. One that rests itself through silence
leaves a plan he has said yes to alone.

The tools jkai has for all this are `ambition_say` (only with his words, in his own chat), `ambitions` and `ambition_note` in
`$lib/tools/tools/brain.ts`, and `plan_offer`, `plan_look` and `what_i_did` in `$lib/tools/tools/brain-plans.ts`.
