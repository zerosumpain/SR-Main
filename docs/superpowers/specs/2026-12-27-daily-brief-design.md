# The daily brief and report, built round what today comes down to

27 December 2026. Spans SR-Main and SR-Workflows.

## Why

The morning message was written from readings, and daydream's findings were added below it as bare titles. A morning could
say "check the plans for tomorrow" while daydream already held the step those plans were waiting on. Votes on the message
were never cast, connections were nearly always empty, and the headline was usually only a place.

## What it does now

1. **06:25 to 06:58, `daydream-brief`** (`src/lib/today/brief.ts`, `brief.server.ts`). Everything waiting on the one needs
   list, daydream's unanswered notes and proposals, and what goes together are put on a table and scored in code: date, being asked,
   thought through, new, his votes, and less for each morning it has already been said. The diary, trip and dates ahead go in as
   context. One model call with no tools picks at most three, joining cards that are one matter, and says why the rest can wait.
2. **Code checks the answer.** A matter must cite a card he can act on, use no figure that is not on a cited card, and not
   repeat another. The headline is shown on screens others can see, so it is never taken from a quiet matter and may not miscount.
   With no model or no allowance the highest scores go out in their own words, and the next wake tries again.
3. **07:00, the workflow.** `GET /api/platform/daydream/briefing` carries `brief`. The composer leads with it, the writer adds two
   or three sentences on the shape of the day, and `briefing-verify` puts the matters under them, whether or not the opening passed.
4. **The report** (`/jkai/daydreams/briefing` and each day's page) opens on the same three, each with its live state and its own
   answers, then yesterday's outcome and what was left out with why. The readings and run health follow.

Answers go through `/api/needs` or the note itself. There is no second list and no new way to act.

## Kept

`app_settings` key `daydream.brief`, 21 days. The day's record also carries `matters`, so an older day still shows them.

## Release order

SR-Main, then SR-Workflows, then `scripts/sql/rebuild-morning-briefing.sql` by hand. Each step works with the one after it missing.
