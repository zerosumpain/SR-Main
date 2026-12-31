# The research step engine

A run is a list of small steps in `research_step`. The background process claims one with a lease, does it in about a
minute and records it. Kill it at any point and the step is claimed again. The web process only writes intent (start,
stop, pause, a new link) and reads the database. Instant, Scan and Brief stay on their own runners in `$lib/deepdive`.

`engine = 'steps'` marks a run made here. Everything older is `classic` and stays readable.

## Rules every step keeps

1. **Safe to repeat.** Look at what is stored, then write. Unique keys do the rest.
2. **Nothing in memory.** No maps, emitters or flags that another process would need.
3. **Pass `signal`** to every fetch and model call.
4. **Money goes through the gate.** Model calls through `askJson`/`askText` in `llm.server.ts`; web searches through
   `search()` in `$lib/deepdive/web-search`. Both ask `currentStepSpend()` first and throw `AllowanceSpent`.
5. **A page is a stranger's words.** Fence it with `fenced()`. The step that reads it has no tools. Code decides which links to follow.
6. **Planning never sees private material.** A step that writes searches gets the question, the run's public findings and
   nothing from mail, Drive files or intel. Documents whose key starts `drive:` are private: never quote them to a search.
   A run's background is read through `openSeed()` (`$lib/deepdive/private.server`), never from `seedContext`: it keeps back
   what a parent run found if that run read a private file. Such a run cannot be shared by link either.
7. **A quote counts only if `locateQuote()` finds it in the stored text.** No quote, no finding. An order the page gives to a
   model reading it (`ordersReader()`) is not evidence either, word for word or not. A page that writes about such orders is.
   A page on its own upkeep (`aboutThePage()`) is not a finding. `bareClaim()` takes the page's name and what it leaves out off
   a finding, so that it states the thing itself: put down to its page, it is never joined with what another page says.
8. **A page is cited for what it says.** `fact_evidence.stance` decides: pages that contradict a finding are named as against it
   (`marksOf()` in `marks.ts`), never among its citations. A bracketed number is a citation only as `marks.ts` reads it.
9. **One release is one voice.** `independentVoices()` counts publishers whose words are the same, or nearly, as one: a passage of
   60 characters inside another, or one of 15 words or more with a word in ten changed. A changed figure makes it another passage.
10. **A model does not settle a dispute by calling both sides the same.** `compare` joins two findings only when their figures
   match and neither denies the other (`opposed()` in `steps/claims.ts`). Kept apart, they are still two findings, not yet a dispute.
   Joined, they keep the plainer wording if one only adds a detail (`saysMore()`). Studies that came out differently are in
   dispute over the question, and where only papers count a study with support is never `contradicted`: its own result is not untrue.
11. **A statement about the world that cites no page says so.** `markUnsourced()` ends it "(no source)", in the text itself, so it
   shows wherever the answer goes. Left alone: linking sentences, saying what the pages do not say, and the writer's own
   judgement, which is only the closed set of shapes in `steps/judgement.ts`. Some of those count only in a section marked
   `ours` in `kinds.ts`. One that carries a figure, a reason or a second statement is marked all the same: when in doubt, mark.
   `measureCited()` counts by the same rule. The summary carries no citations and is not marked.
12. **The reader is never told how the engine works.** `forTheReader()` takes "supplied findings" and "marked as single-source" out.
13. **Plain words** in every `note`, headline and error: they are shown to the owner.

## Rounds

`plan` → `look`, `read`, `extract` (these flow together) → `compare` → `challenge` → `write` → `connect` → `settle`.
`settle` ends the run, starts the next round, or rests it until `next_round_at`. `check-page`, `make` and `check-claim` belong
to no round and run whenever due. The barrier is `ordFor()`.

- **Closing.** A stop, or the end date, queues one last round (`closingSteps`, whose payload says `closing`). Nothing can be
  added to a run once that has begun.
- **What is left over.** A page step skipped before it was done is marked `{ dropped: true }`, and `carryOver()` takes it into
  the next round. Searches are planned afresh. `enqueue(..., { revive: true })` puts a skipped step back under its own key.
- **What comes late.** A page or question given while a round is ending gets a round of its own (`settle`), as does one given
  to a run that was resting and paused (`resumeRun`).
- **No answer.** A run that read pages, met no fault and found nothing is `complete` with no report, and `error_message` says so.
  `failed` is for a run that could not do its work.
- **Money.** The last `KEPT_FOR_WRITING` model calls, of the run and of the day, are for `write`. A standing run out of
  thinking for the day answers from what it has and reads the rest next round; a run made once waits for tomorrow.
- **Fairness.** One run holds two lanes at most, and the run served longest ago goes next.
- **Dying workers.** A step is claimed `MAX_ATTEMPTS` times; `failAbandoned()`, called by `tend()`, then marks it failed.
- `tend()` runs before each drain: it pauses, closes, wakes and rescues runs. `tellOwner()` sends what is worth a notice.

| Table | Holds |
|---|---|
| `research_document` | one page or file, fetched once, shared by runs (`key` is unique) |
| `source` | the link between a run and a document, with its citation `number` |
| `fact` | a finding, with its `standing` |
| `fact_evidence` | who says it or denies it, in what words |
| `research_lead` | a line of enquiry, as before |
| `research_update` | the dated feed: "What's new" |
| `research_link` | ties to other runs and the rest of the site, with the reason |
| `research_watch`, `research_document_version` | watched pages and what they said before |
| `research_artefact` | things made |
| `research_check` | quick fact checks |

## Who provides what

Signatures are the contract between modules. Change one only by changing this file too.

```ts
// llm.server.ts
askJson<T>(o: { system: string; user: string; role?: 'fast' | 'deep'; maxTokens?: number; signal?: AbortSignal }): Promise<T>
askText(o: same): Promise<string>
askGrounded(o: { question: string; signal?: AbortSignal }): Promise<{ text: string; links: { url: string; title: string }[] }>  // the ChatGPT subscription's own search; no cash
// untrusted.ts (pure)
fenced(label: string, text: string): string           // wraps page text, strips look-alike fences
UNTRUSTED_RULE: string                                // the sentence every reading prompt carries
ordersReader(text: string, start: number, length: number): boolean     // is this stretch part of an order to the model reading the page?
// quotes.ts (pure)
locateQuote(text: string, quote: string): { start: number; quote: string } | null   // tolerant of whitespace, dashes and quote marks; returns the page's own words
// url.ts (pure)
documentKey(url: string): string                      // drops fragments, tracking parameters, www, trailing slash; arXiv and DOI forms fold together
publisherOf(url: string, given?: string): string      // registrable domain, or the given name
// page-store.server.ts
ensureDocument(c: Candidate, exec?): Promise<ResearchDocument>
addSource(o: { sessionId: string; candidate: Candidate; addedBy: string; leadId?: string }, exec?): Promise<{ sourceId: string; documentId: string; isNew: boolean }>  // gives the citation number
readDocument(id: string, o: { signal?: AbortSignal; maxAgeMs?: number; allowPaid?: boolean }): Promise<{ state: 'ok' | 'unchanged' | 'blocked' | 'gone' | 'failed'; document: ResearchDocument; changed: boolean; passing?: boolean }>  // passing: busy or out of reach, worth another try
fetchPage(url, o: { signal?; etag?; lastModified?; allowPaid?; directOnly? }): Promise<FetchedPage>  // reads without storing
// robots.server.ts
mayFetch(url: string): Promise<boolean>;  waitTurn(url: string, signal?): Promise<void>
// watch.server.ts
watchDocument(o: { documentId; sessionId?; principalId?; everyHours?; important?; endsAt? }): Promise<ResearchWatch>
checkPage: StepHandler;  queueDueWatches(now: Date): Promise<number>    // the text of a watched page is changed only here
// drive.server.ts
ensureRunFolder(sessionId): Promise<string>;  keepInDrive(sessionId, sourceIds): Promise<{ folder: string; outcomes: SaveOutcome[] }>  // from the text held; nothing is bought
findRunFolder(id, storedFolder): Promise<string | null>    // where the files are now: a renamed folder is followed
// SR-Drive reads a file's description to say which run it came from ($lib/drive/research.server there). Change both together:
//   the note:    "Research note /research/<id>. Question: <topic>"
//   a kept page: "From research /research/<id>. Read <d Month yyyy>. Original: <url> Question: <topic>"
// sources/registry.ts
interface SourceAdapter { id: string; label: string; paid: boolean; minGapMs: number; search(q: string, o: { limit: number; since?: Date; signal?: AbortSignal }): Promise<Candidate[]>; available?(): Promise<boolean> }
// Skip an adapter whose available() says false: its key is not saved (openalex, factcheck). Keys are kept on Admin, Connections, Keys; see source-keys.ts.
// 'factcheck' is Google's index of published fact checks. checkClaim asks it FIRST, after past checks and past research, then opens the checker's page:
// its rating is a lead in the checker's own words and never becomes our verdict without a quoted passage.
adapterFor(id: string): SourceAdapter | null;  ADAPTERS: SourceAdapter[]      // 'web' is the Brave and Tavily balancer; 'grounded' the subscription's search
// kinds.ts (pure)
recipeFor(kind: ResearchKind): Recipe          // label, blurb, sources[], planner, judge, tests, doubter, sections[], tables?, writer, citedAtLeast; see `Recipe` for the rest
// steps/index.server.ts
HANDLERS: Partial<Record<StepKind, StepHandler>>
// runs.server.ts
startRun(o: StartRun): Promise<ResearchSession>;  stopRun(id); pauseRun(id); resumeRun(id); addLinks(id, urls[], driveFileIds?); askNext(id, question)
controlRun(id, 'stop' | 'pause' | 'resume'): Promise<Answer>;  newRound(tx, run)     // newRound: the run's row must be locked
// view.server.ts                              one projection for the page, the phone and jkai
runView(id: string): Promise<RunView>;  runCards(o): Promise<RunCard[]>;  boardView(principal): Promise<BoardView>
// links.server.ts
connectRun: StepHandler;  relatedRuns(id): Promise<RelatedRun[]>
// check.server.ts
checkClaim: StepHandler;  startCheck(o: { claim; principalId; sessionId?; askedFrom; allowPaid? }): Promise<ResearchCheck>
runCheckNow(claim, o): Promise<{ check: ResearchCheck; complete: boolean }>    // while the asker waits; the background finishes what it did not
// A check cut short stays 'working' until the background ends it: only 'done' is a verdict.
// make.server.ts
makeArtefact: StepHandler;  startArtefact(r: ArtefactRequest, principalId): Promise<ResearchArtefact>
markStale(used: { sourceIds?; factIds? }, reason): Promise<number>;  refreshStale(rows)   // refreshStale notices changed pages when the thing is read
// Casebook is asked once for each pack (the artefact's id is its `requestId`), and Linework once for each drawing: asking twice could pay twice.
```
