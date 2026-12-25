# What goes together

Email, calendar, documents, trips, chats, research, activities, places and
recordings are read as one thing. Daydream finds what belongs together across
them, decides whether that is worth his time, and says why. Drive searches all of
it. jkai's first page and the phone's Actions screen show what was worth saying.

## How a finding is made

1. **Traces** (`src/lib/daydream/joined/traces*.ts`). Each stream becomes the
   same small shape: title, words, names, amounts, dates, a link. A stream that
   cannot be read is named as missing; it does not stop the others.
2. **Links** (`join.ts`). Two traces are linked by something rare: a booking
   code, a name, an amount, an uncommon word, or a fixed date inside a trip. A
   travel paper is linked to a trip it will not outlast by six months. No model.
3. **Promise** (`worth.ts`). Code scores what there is to lose, 0 to 100. Under
   30, no model is asked.
4. **The hourly look** (`heartbeat/activities/daydream-joined.ts`). The best
   four groups not yet looked at go to one think cycle. A note has to join two
   streams, name a stake (money, time, risk, people, health, plans), score itself
   1 to 5 and say why. A figure that is on none of its cards throws it away.
5. **The bar** (`judge.ts`). Worth is the model's score times 14, plus three
   tenths of the promise. It has to reach 60 to be shown. "Not worth it" raises
   the bar for that stake by 4 and "Good to know" lowers it by 3, between 48 and
   80.
6. **What was left** is kept with its reason and shown in Drive, closed.

At 82 or more, with a date inside a week, it may also be sent to him.

## Where it is shown

One list (`today/waiting.ts`), kind `joined`, answered by `POST /api/needs`.

| Answer | What it does |
|---|---|
| `do` | Runs the step code can already do: a reminder, a diary entry, a draft |
| `undo` | Takes it back, and puts the finding in front of him again |
| `ask` | Opens jkai with the note attached |
| `good`, `no` | Rates it, and moves the bar |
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
