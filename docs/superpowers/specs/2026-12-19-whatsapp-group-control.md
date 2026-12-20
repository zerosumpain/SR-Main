# WhatsApp group control: voice by need, memory that follows the chat, and a guard you can see

2026-12-19. Owner brief: a much better dashboard for how jkai behaves in each
WhatsApp group; real assurances that nothing can leak; personality tailored to
what the conversation needs; memory should play a smaller part, led by recent
conversation topics rather than the core memories it happened to select; all of
it tuned from the panel.

Builds on `2026-12-15-whatsapp-group-engine.md` (the engine itself).

## What was wrong

- `loadPromptMemory` put **every** person note and **every** fact into every
  reply (up to 150 notes), plus the five latest jokes and quotes, under "use it
  naturally". In a group with a long history, memory outweighed the chat.
- The voice was one setting for every moment: the same humour for banter and
  for someone sharing bad news.
- The separation from jkai was real but invisible: the panel said so in prose
  and the only enforcement was a build test.

## What changes

### Tuning (`group/tuning.ts`, column `whatsapp_group.tuning`, jsonb, default `{}`)

One JSON column, cleaned on every read, so later controls need no migration.

- **Voice by need**: `banter`, `plans`, `question`, `support`, `debate`, each
  on/off with a humour level (or the group's own) and a note. The prompt asks
  the model to read the room and use the matching voice; it returns
  `"need"` in its JSON, which is logged per reply. "Someone struggling always
  beats a joke" is fixed text.
- **Memory weight**: `off | light (default) | balanced | rich`; **callbacks**:
  `never | rare (default) | often`; **history**: 20/40/80 messages;
  **topic window**: diary entries from the last N days count as current.
- **Blocked terms**: words the guard refuses outright.

### Recall (`group/recall.ts`, pure)

Current topics come from the recent member messages (latest weigh most; words
said in several messages or matching a recent diary topic are boosted) and the
diary topics inside the window. Then:

| Weight | People notes | Facts | Diary | Plans |
|---|---|---|---|---|
| off | none | none | none | due within 14 days |
| light | people speaking (2 each, 6 max) | matching the topic, 3 | 2 in window + 1 older matching | due within 30 days |
| balanced | speaking (3 each) + 2 matching | matching, 6 | 3 + 2 | all live |
| rich | all | all | 3 + 2 | all live |

Pinned notes are always in. Jokes and quotes: none at `never`, one *matching*
at `rare`, up to three at `often`. Below `rich` the memory block is headed as
background that must not steer the conversation.

### The outbound guard (`group/guard.ts`, pure)

Every reply, poll and web-search query is checked before it leaves:

- phone numbers (9–15 digits) and email addresses nobody in the group wrote;
- the group's blocked terms, even if a member said them first;
- recited private text: 7 consecutive words from the instructions,
  never-mention list, base prompt, roast rules or need notes (12 from the fixed
  ground rules, so "I can't do that from here" stays allowed), or a
  never-mention line verbatim;
- key/token/password shapes; IP addresses not in the chat; internal host names.

A refused draft is rewritten once with the reason; if the rewrite fails too,
only a reaction (if any) is sent. The draft is stored as a `blocked` row in
`whatsapp_group_message` with `meta` (reasons, detail). `store.server` excludes
`blocked` rows from every read the engine makes, so the model never sees them.
A refused search query is not sent; the model is told the search was refused.

### Per-reply record (`whatsapp_group_message.meta`, jsonb, nullable)

need read, notes used / total, diary entries used, top topics, searched, guard
result (`passed | rewritten | blocked`), unprompted kind.

### Editable prompts (`group/templates.ts`, stored in `tuning.prompts`)

Every piece of text the engine writes is a named template with a default:
ground rules, each tone line (humour, spice, emoji, length, roast fallback,
read-only), the words around voice by need, the current-topic line, the memory
headings per weight and callback lines, the unprompted frame and each brief
(week/day reminder, starter, awards, recap, with `{placeholders}`), the
memory-upkeep guidance and the answers to in-chat commands. A group's override
replaces the default for that group only; empty or unchanged means the default
(only differences are stored). The base prompt keeps its own column.

Fixed and shown read-only: the reply JSON contract, the upkeep JSON format and
the diary format, because the engine parses them.

Prompt text cannot widen reach: that is code (boundary test, OpenRouter-only
route, guard). A rewritten ground rule is still checked for recital at 12
words; other rewritten templates join the guard's private texts at 7.

### One composer (`group/compose.ts`, pure)

`composeTurn` builds settings, tuning, recall, prompt input and the guard
context; the engine replies with it and the panel previews with it, so the
preview is the real prompt.

## The panel

- **Overview**: tiles for safety (checks passing, replies stopped), memory per
  reply (notes the next reply would use, and the recent average), voice lately
  (needs read in the log).
- **Voice**: a "Voice by need" section, one card per need.
- **Memory**: memory weight, callbacks, history, topic window, and a live
  "What the next reply would read" panel (current topics, notes used of total,
  each chosen item and why). It recomputes as settings change, before saving.
- **Prompts** (new): the next reply in full (live, with unsaved changes), the
  base prompt, then every template by section with a Rewritten marker, a
  reset per template and a reset-all; the fixed formats read-only.
- **Safety** (new): checks computed on page load
  (`group-assurance.server.ts`, outside the engine because it reads jkai's
  table):
  1. the model route resolves to OpenRouter (live `resolveWhatsAppGroupModel`);
  2. no jkai tools/memory/graph/MCP (the boundary test; marked "every release");
  3. `jkai_conversations` has no thread with this group's key;
  4. the next reply's saved prompt contains none of another group's notes;
  5. the owner's number is not in the prompt;
  6. guard counts over the last 30 messages;
  7. search sends only a checked query;
  8. memory keyed to this group.

  Plus the blocked-terms box, the log of sent/rewritten/refused messages with
  need and memory use, and the full prompt of the next reply.
- The group list flags any failing check.

## Decision log

| Fork | Options | Chosen | Why | Reversible |
|---|---|---|---|---|
| Where new settings live | columns / one jsonb | one jsonb `tuning` | cleaned on read; future controls need no migration | yes |
| Need detection | classifier call / the reply model | the reply model, in the same JSON | no extra call or latency; logged per reply | yes |
| Memory default | keep rich / light | light | the owner's brief: memory plays too large a part | per group |
| Guard on failure | send anyway / drop / rewrite once | rewrite once, then drop | a leak is worse than silence; one retry keeps replies flowing | yes |
| Refused drafts | discard / log | log as `blocked` rows, excluded from engine reads | the owner can see what was stopped | yes |
| Preview | server only / shared pure code | shared pure composer, run in the browser | live with unsaved changes, identical to the engine | yes |
| Safety checks | static prose / computed | computed per page load | "real assurances" | yes |
| Editable prompts | some / all text | all text except the parsed JSON formats | the owner asked for the raw prompts, editable | per template |
| Prompt overrides scope | global / per group | per group, in `tuning` | the panel is per group; no migration | yes |

## 2026-12-20: moving on, and learning more

John: "learn more about what's going on in group chats and not drag on topics
in conversations if they've not come up in the past 4 hours. The hotel booking
topic is dead."

- **Live window** (`tuning.liveHours`, 1/2/4/8/24, default 4) replaces the
  7-day topic window (`topicDays`, dropped). Current topics come only from
  members' messages in the window, and the diary no longer adds topics of its
  own. Memory is read for live topics and live speakers only. A plan is in a
  reply only when the live chat is about it or it is close (light: 48h),
  otherwise it waits for its own reminders. The transcript marks off messages
  older than the window as finished background. The prompt states the rule
  (template `live_rule`) and, when nothing is live, says so (`quiet_line`).
- **Finished topics** (`tuning.finishedTopics`, one per line, on the Memory
  tab with suggestions taken from live plans and recent diary topics). Notes,
  diary and plans that touch one are kept out. A one-word topic matches on that
  word; longer topics need two of their words, by four-letter prefix. jkai
  never raises a finished topic (`finished_line`); a member raising one in the
  live window lifts it for that turn only. Upkeep learns nothing about it, and
  plans about it are set to dropped in code. Reminders skip them.
- **Learning more.** A new note kind `news` ("Lately") records what is going
  on in someone's life, kept 21 days in recall. Replies see it for whoever is
  talking; conversation starters read the freshest of it and are told to start
  something new rather than reopen old plans. Upkeep now also runs every 12
  member messages (`LEARN_EVERY`), not only after jkai speaks or a lull, and
  its guidance says to learn generously.
- **The panel** shows what was kept out and why ("not raised in the last 4h",
  "finished: …").

## 2026-12-20: lighter material

- **Bets** (`predictions` switch): upkeep records bold, checkable claims as agreements with `kind = 'bet'` (`what` the claim, `open` the stake, `due` when it settles) and settles them with `status: done` plus `outcome`. Recall shows a bet only when it is being talked about, due within a week, or for a game. Once due (up to a fortnight after), the scheduler sends one unbudgeted "verdict" message in the daytime. Bets never get plan reminders. New columns `whatsapp_group_agreement.kind` and `.outcome` (no new table, so no GRANT).
- **Weekly superlatives** (Friday from 16:00, 40+ member messages): counted in `fun.ts` from the week's rows, so the figures are real before the model writes them up.
- **On this day**: a diary entry from exactly a year or a month ago, with best moments, not on a finished topic; at most one every 14 days.
- **Topical hooks**: after a quiet day, one of the group's `tuning.interests` (in turn) is searched as "<interest> latest news this week". The query goes through the outbound guard and only the interest leaves. The results go into the brief and into the guard's `seen`. Needs both the `hooks` and `search` switches; at most one every 4 days.
- **Games**: when the latest member message asks for a quiz or game, or jkai ran a round in the last 45 minutes (`meta.game`), recall uses purpose `game`: people, Lately, jokes, quotes and the diary's best moments, whatever the topic. Finished topics stay out. `game_line` is added to the prompt.
- Superlatives, on this day and hooks spend from the weekly unprompted budget.
