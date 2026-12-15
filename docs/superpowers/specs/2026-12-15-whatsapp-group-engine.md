# WhatsApp group engine — groups entirely separate from jkai

2026-12-15. Owner brief: a WhatsApp group's conversation and memory must be
entirely separate from any MCP, graph or core jkai capability; the experience is
tailored per group (prompt, tone); memory is granular (what was talked about,
not a few facts); and jkai acts as the group's compère — humour, interactivity,
push messages that start a conversation or recall an agreement — adding value
without overstepping.

## What changes

Group turns stop calling SR-Jkai-Core. A small engine inside the WhatsApp
worker (`src/lib/integrations/whatsapp/group/`) answers them:

- **Its own prompt.** A per-group base prompt (or the engine default) plus
  ground rules in code, tone settings, persona, instructions, the group's own
  memory. Never the soul, owner memory, graph, skills or tool catalogue.
- **Its own model route.** Workload `whatsapp-group`, OpenRouter only
  (`requires: 'openrouter'`): never a Codex agent, which runs as a CLI on the
  host and must never read text written by people outside the household.
- **No tools.** The model returns one JSON action: reply text, an emoji
  reaction, a native WhatsApp poll, or a web-search request. Search is one call
  to the site's search balancer (`$lib/deepdive/web-search`), not a jkai tool;
  the results go back for one more pass.
- **Its own tables**, every row keyed by the chat (`u_wag-<id>`):
  `whatsapp_group_message` (the transcript), `whatsapp_chat_memory` (extended:
  kind, subject, pinned), `whatsapp_group_episode` (session diaries),
  `whatsapp_group_agreement` (plans and promises), `whatsapp_group_nudge`
  (everything jkai sent unprompted, for the budget and back-off).
- **A boundary test** fails CI if anything under the engine imports jkai
  chat/tools/memory/intel/MCP/workflow code or the Core client.

DMs with contacts stay on the existing restricted Core path for now.

## Memory

- **Transcript**: every message, searchable by the engine for its own chat.
- **Episodes**: after a lull (45 minutes quiet, at least 6 new messages), one
  maintenance call writes a diary entry: summary, topics, mood, highlights.
- **Notes** (`whatsapp_chat_memory.kind`): `person` (with `subject`), `joke`
  (running jokes, for callbacks), `quote` (hall of fame), `fact`.
  Duplicates are merged by the same call. Pinned and owner-added notes are
  never removed automatically.
- **Agreements**: what, who, when (`due_at` when a date is known), where,
  status (`open` → `settled` / `done` / `dropped`).
- A turn sees the recent 40 messages, all pinned notes, people, the five most
  recent jokes, open agreements, the last three episodes and any episode or
  quote matching words in the message.

## Compère behaviour

- **In replies**: callbacks to running jokes, roasts within the group's roast
  rules, translation on request, games on request (would-you-rather, two
  truths and a lie, a quiz built from the group's own memory), polls,
  reactions in place of a message when a message adds nothing.
- **Unprompted** (scheduler in the worker, every five minutes):
  - Agreement nudges: an unsettled agreement a week out, and on the morning of
    the day. Posted in the group only — never a calendar.
  - Conversation starters when the group has been quiet for three days.
  - A monthly awards post with a poll, on the first Sunday.
  - A weekly "previously on" recap when the week had two or more episodes.
- **Guardrails**: `unprompted_per_week` (per group, default 2; agreement
  nudges do not count), quiet hours (default 22:00–09:00 Europe/London),
  back-off (two unanswered unprompted messages in a row double the gap), "jkai
  quiet" mutes for a day, "jkai stop nudging" turns unprompted messages off.
  Never brings up intimate topics unprompted; only nudges about agreements both
  sides made; never messages a member privately about the group.

## Per-group settings (contacts panel)

Base prompt, persona, instructions, reply length, humour (0–3), spice
(clean / cheeky / adult), roast rules, emoji (none / some / lots), language,
features (search, polls, reactions, games, awards, recaps, translation),
unprompted per week, nudges on/off, quiet hours, memory on/off, read-only.
Read-only in the engine: no notes, episodes or agreements are kept and nothing
is sent unprompted. The capability ticks and ceiling no longer apply to groups
(they granted jkai tools) and are hidden for them.

## Migration

The one live group thread moves from `jkai_conversations` /
`orchestrator_chats` into `whatsapp_group_message` (speaker parsed from the
`[Name]: ` prefix), then the Core thread is deleted. Existing notes keep their
chat key and become `kind = 'fact'`. A `pg_dump` of the rows is taken first.

## Decision Log

| Fork | Options | Chosen | Why | Reversible |
|---|---|---|---|---|
| Where the engine lives | new app / Core / Main worker | Main WhatsApp worker | It already owns the socket and group policy; a new app adds a gateway and release for one feature | yes |
| Model route | chat workload / own workload | own workload, OpenRouter only | the chat workload is Codex, an agent CLI on the host; group text is untrusted | yes (picker) |
| Model choice | constant / router | pin → router `general` (if OpenRouter) → site alt-OpenRouter model → constant | the owner's rule: never a hard-coded primary | yes |
| Tools | function calling / JSON action | JSON action | provider-agnostic, and there is nothing to call but search | yes |
| Web search | none / jkai tool / direct | direct search-balancer call (owner chose 1a) | the "look someone up" requests need it; the balancer is a library, not a jkai capability | yes (per-group toggle) |
| Poll results | decrypt votes / not read | not read | vote decryption needs the poll secret and message store; WhatsApp shows results natively | yes |
| DMs | move too / stay | stay on restricted Core | the brief named groups; DMs have no compère settings | yes |
| Contact read-only inside a group | blocks memory / prompt only | prompt line only | the engine cannot write anywhere outside the group; the group's own read-only governs memory | yes |
| Unprompted budget | fixed / setting | per-group setting, default 2 a week (owner asked for a variable) | — | yes |
| Old Core thread | keep / delete | delete after copying (owner chose 2a) | separation means no copy left in Core | backup dump kept |
