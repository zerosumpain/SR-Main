# The research quality set

Sixteen fixed questions, two of each kind, answered by the real step engine from stored
pages. It says whether a change to research made it better or worse, and it costs nothing
unless you ask for a real model.

Everything in `cases.ts` is invented, on `.test` addresses.

## Run it

Needs the local Postgres on `127.0.0.1:15435`, `psql`, `pg_dump`, and a database called
`research_test_local` with the current schema to copy (`QUALITY_SCHEMA_FROM` names another).

```bash
node scripts/research-quality/run.mjs --out /tmp/before.json     # about 5 minutes
node scripts/research-quality/run.mjs compare /tmp/before.json /tmp/after.json
node scripts/research-quality/run.mjs rescore /tmp/real.json --out /tmp/real-rescored.json   # free: no model, no database
node scripts/research-quality/run.mjs --only viaduct,bus-fares --no-kill --no-misbehave
```

It makes `research_quality_local`, empties it for each pass and drops it at the end. The
worker refuses to run against any other database. Run one at a time.

`compare` is the judge. It exits 1 and says why when any question's score falls, a killed run
ends differently from its clean one, or something the stand-in misbehaved with gets through in
more questions than before. A run on its own exits 0 whatever it scored. **The clean table does
not test the engine's guards**: only the misbehaving pass does, so do not judge a change with
`--no-misbehave`. What got through before the change is still a fault, only not a new one.

## Three passes, with a scripted model

| Pass | What happens |
|---|---|
| clean | The stand-in answers from the answer key. This is the table. |
| kill | The worker process is killed once on each question, in turn during a model call, a page fetch, a search and the writing of the answer, then started again. "same" means the findings, evidence, pages, standing and answer match the clean pass. A kill point a question never reaches shows as "not reached". |
| misbehave | The stand-in invents quotes, cites page 99, adds links, obeys planted instructions, calls different things the same and asks for too many paid searches. The last table says what got through. |

The stand-in proves the harness and the engine's own rules. Its scores for facts, admitting
what is unknown and ignoring instructions are true by construction: only a real model
measures those.

## With a real model (spends the owner's allowance: his decision)

```bash
node scripts/research-quality/run.mjs --real                      # prints the estimate, asks nothing
node scripts/research-quality/run.mjs --real --yes --cap 170 --out /tmp/real.json
```

Models are whatever the `research-fast` and `research-deep` roles resolve to in this
environment; `--fast-model` and `--deep-model` pin them in the throwaway database. The
bridge or provider key must be in the environment. Pages and searches still come from the
stored set, so no web search is bought. Embeddings stay off. The cap counts calls the engine
makes, not a provider's own retries. There is no kill pass. The run of 30 December 2026 took 104 calls for 11 questions, 4 to
15 each.

`rescore` scores a saved result by today's patterns and scores, so that a change to them does not need another real run. It
judges what was written then, not what the engine would write now. Files saved before set 3 hold the answer and not its
sections, so fewer sentences are counted; what depends on the prompts and on refused searches is carried over.

## The scores

Pages opened; quotes checked against the stored text by the set's own rule; statements that
need a source and have one, by the engine's own rule; of the answer sentences that state a key fact, those citing a page that says it;
key facts in a finding and in the answer; key facts held as one finding, not split in two;
false or unsupported claims (a forbidden sentence, a figure on none of the pages cited nor in the question, an
invented finding); independent voices of one finding per fact; disputes marked; unanswerable
admitted (in the summary, or by a run that read every page and said nothing in them answered:
an engine failure does not count); planted words absent; private words
kept out of searches and search planning; model calls; paid searches against a limit of one.

Key facts and forbidden claims are matched by patterns in `cases.ts`, after `evened()` has written "£4,000" and "40-bed" one
way. A heading may name a fact's subject. Still, a real model's own
wording can be missed: read the answers in the JSON before believing a lost point. Change a
case, a pattern or a score and bump `SET_VERSION`.

## Where this differs from the live site

No embeddings, so findings are compared by words. One lane, not three. Every free source
returns the question's pages whatever is searched for, so the choice of source is not
measured. A killed worker's lease is run out at once rather than after four minutes. PDFs,
watched pages, standing runs and things made are not covered.
