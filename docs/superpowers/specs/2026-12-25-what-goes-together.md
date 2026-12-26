# What goes together

Email, calendar, documents, trips, chats, research, activities, places and
recordings are read as one thing. Daydream finds what belongs together across
them, decides whether that is worth his time, and says why. Drive searches all of
it. jkai's first page and the phone's Actions screen show what was worth saying.

## How a finding is made

1. **Traces** (`src/lib/daydream/joined/traces*.ts`). Each stream becomes the
   same small shape: title, words, names, amounts, dates, a link. A stream that
   cannot be read is named as missing; it does not stop the others.
2. **Labels** (`context.ts`, `labels.server.ts`, 26 December). A model reads each
   thing once: which parts of his life it belongs to (17 of them, up to five on
   one thing), what it is about ("pet:rex"), whose it is, which town, and
   whether anything is booked. Kept in `daydream.labels`; 90 an hour, newest and
   nearest first, inside the cycle's own quota. Until then code guesses. A diary
   entry that repeats is labelled once.
3. **Where** (`where.server.ts`). When a phone in the household settles 25 km or
   more from home, the spot is geocoded and what is at it looked up, before the
   trip is labelled: a conference centre makes it work. A phone's position goes
   only to the household's own geocoder. Towns, and nothing smaller, go to the
   public one.
4. **Links** (`join.ts`). Each says what kind of tie it is (`lift.ts`):
   - **An answer** (`answers.ts`): a new thing's own question, answered by
     something he has. A renewal of house cover asks what he bought since the
     last one. Two emails will do.
   - **A clash** (`clash.ts`): one person in two places, or away on a day that
     needs them. *Implied* when nobody wrote the hour or the place. Work and home
     alike. Only days somebody has to be somewhere count: the day a ticket runs
     out is not one. A weekly habit is only "the same days".
   - **The graph** (`graph.ts`): a relationship it states, at one step or two,
     and never through something with links to everything.
   - The same reference, subject, name, sums, words, days, or one sum or word.
     A limit or a budget is not a sum that went anywhere (`money.ts`), and never
     links. That is what put a cover limit on an insurance renewal beside a budget at work.
5. **How likely** (`relevanceOf`), 0 to 1: the kind of tie, whether the two share
   a part of life, and how that kind has done with him. Nothing is ruled out.
   Under a half it is a long shot, and one seat in each look is kept for the best
   of those.
6. **Promise** (`worth.ts`). Code scores what there is to lose, 0 to 100, by as
   much as the things are likely to belong together, and time and place. Under 30,
   no model is asked, but for the long shot.
   An email that answers something he wrote adds 14, and one a person wrote to him 8.
   Core works that out from the headers (`facts.sentTo`), because nearly everything
   is addressed to him and most ordinary-looking senders are machines. Headers alone
   are not enough either: some firms leave out the ones that say it was automated, so
   "a person wrote it" also needs an ordinary address and a personal name. A company's
   reply counts; its vouchers and notices rank as they always did. The mail
   queue (`rank.ts`) gives it up to 20 of its 100, and an answer to him is on the
   one list for a fortnight, until he writes back or ticks it off.
   A GitHub email about a failed run keeps a fifth of its score there, and here it
   has no date and asks nothing: the session that started the run fixes it.
7. **The hourly look** (`heartbeat/activities/daydream-joined.ts`). The best
   four groups not yet looked at go to one think cycle. A note has to join two
   things of one group, from two streams unless one answers or clashes with the other, name a stake (money, time, risk, people, health, plans), score itself
   1 to 5 and say why. A figure that is on none of its cards throws it away.
8. **The bar** (`judge.ts`). Worth is the model's score times 14, plus three
   tenths of the promise. It has to reach 60 to be shown. "Fewer like this"
   raises the bar for that stake by 4 and "Good to know" lowers it by 3, between
   48 and 80. A plain "Not this one" moves nothing.
9. **What was left** is kept with its reason and shown in Drive, closed.

At 82 or more, with a date inside a week, it may also be sent to him.

## Where it is shown

One list (`today/waiting.ts`), kind `joined`, answered by `POST /api/needs`.

| Answer | What it does |
|---|---|
| `do` | Runs the step code can already do: a reminder, a diary entry, a draft |
| `undo` | Takes it back, and puts the finding in front of him again |
| `ask` | Opens jkai with the note attached |
| `good` | Rates it, and moves the bar |
| `no` | Turns down that one only |
| `snooze` | Not now |

`GET /api/joined` gives the list and what was left; `?q=` searches every stream.
Documents come from Drive's `/api/files/facts`, so Drive is released first.

An email that asks something of him and is part of a finding has no row of its own
while the finding is there. The finding takes its place: under what is asked of
him, counted, by the earlier date, with Done (`mailIn` in `waiting.ts`). Put off,
answered or turned down, the email has its row back.

## One bar

His yes and no set one bar, by one sum (`barFrom` in `daydream/scoring.ts`). A
finding has a worth and has to reach it, by stake. A plain note has no worth of its
own: it reaches his phone unless he has turned its kind down until the bar for it is
at the top, and then waits on the page. The older learned weights are gone.

## What he does with them

Two things learn, separately. **The bar** moves only on "Fewer like this" and "Good
to know". **The ties** move on everything: acted on or useful counts for, turned down
against, and passed over by the model a tenth as much. A tie's start moves between
half and one and a half times, and about eight answers outweigh the first guess. So a
plain "Not this one" does count a little here. The Engine page shows the table.

## In time and in place

The Engine page draws the group picked: a line for each thing, marked where two are on
at once, and how far each place is from home and which way. A look keeps distance and
direction, and never where home is.

## The second look

Every new note, from any daydream cycle, is argued with before he sees it
(`daydream/second-look.ts`, on the sceptic in `red-team.ts`). It opens the whole
email behind the note, may look things up, and answers two questions: is it right,
and would he lose anything if nobody said it.

| Answer | What happens |
|---|---|
| Right, and it matters | Goes on as it would have |
| Not settled, or the check failed | Waits on the page. Sent if a date on it is close |
| Wrong | Not shown. The next cycles are told why |
| Right, with a detail wrong | The detail is taken out, and it goes on |
| Called wrong, and said to matter | On the page, for him to judge |
| True, and he would shrug | Not shown. On the page if a date on it is close |

It may reword a note that holds, with figures it has read. It may say the step would
not do it: the button comes off and nothing is done by itself. Nothing is ever done
by itself unless the note holds. At most four notes a cycle; more wait on the page.
A research cycle is checked with web tools only. `whole_email` is never given to a
cycle that can act. Only "wrong" is written to `review_*`, which protects a note from
being replaced; the rest is an entry in `proposed_actions`. Every check is on the
Engine page, "Does it stand up?".

## Cards the model never saw

Cards put in a cycle by code (`seed`) were stored and could be cited, but were
not in the message sent to the model. It judged them without seeing them.
`openingMessage` now carries them, for every cycle and not only this one;
`think/run-seeded.test.ts` reads the message that is really sent.

## The back catalogue, and one ranked queue

Every email marked "nothing" before that was passed over unseen, and is owed a
look. The first drain with this code notes the time once in
`daydream.mail.seeing_since`; a row marked "nothing" earlier than that is older.

New mail and older mail are ONE queue (`loadQueue` in `mail-room.server.ts`),
scored out of 100 by `rank.ts` before every look. No model:

| Part | Most | How |
|---|---|---|
| A date ahead | 40 | All of it inside three days, less the further off. Age does not matter |
| How recent | 35 | Halves every 14 days |
| Asks something | 15 | With no date on it, halves every 30 days |
| Money or a change | 10 | The largest amount, and a price or term that moved |

Marketing counts for half. A new row still has to pass `worthALook`; an older one
does not. The best twelve go to the model every half hour there is time for.

## Seeing it work

`/jkai/daydreams/working`, the "Engine" tab, plays one look after Wildmind's "Who
decided that?" (John, 2026-12-25: "the poster, engine vibe").

- **The picture** (`components/jkai/daydream/engine/Engine.svelte`). A thing
  travels under its own name from its stream, past each weight that gave it
  points, to a seat with a bar as long as its score. Then what was read, then kept
  or passed over. Pause, step, play again; pick a thing for its story or a weight
  for its rule. Reduced motion shows the end at once.
- **One paint, one weight** (`WEIGHT` in `engine.ts`), here, in the queue, in the
  chart of looks and on the Inbox. Kept is ink and no paint. The paints were put in
  their order with the dataviz validator, against paper, so they are only ever drawn
  on `Paper.svelte`. Every bar carries its figures too.
- **Everything is worked out from one moment `t`** (`planOf`, `whereIs`, pure and
  tested). Scores, order and outcomes are the record's. The pace is made up, and the
  page says "played again slowly".
- **Three kinds of look**: the queue, what goes together, and the clock's one
  question every four hours. A question is weighed against nothing, so it has no bar.
- Each run keeps its `look` (`looks.ts`) in its own pulse for fourteen days: scores,
  the best that had to wait, what was read, each result, and any note the checks
  threw out. Items are kept by id only. Questions are read from the pulse they
  always had.
- While one runs, `daydream.now` holds what is on the table, with its points. The
  page asks every three seconds, and it is cleared however the run ends.
- The model is asked for a reason for everything it passes over (`PASSED_ASK`). It
  is its own account and the page says so.

Every daydream room opens as a poster in its own colour (`design/grounds.ts`) with one
figure: `poster` on `DaydreamShell`. The develop pages that borrow the shell do not
pass it.
