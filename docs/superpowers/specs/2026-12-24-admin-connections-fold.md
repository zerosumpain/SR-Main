# Admin: Connections folded to three pages

Eight pages under Admin, Connections became three: Status, Keys and Scraper.
This is steps 1 and 2 of a longer consolidation; Engines is step 3, below.

## What moved

| Old page | Now |
|---|---|
| `/admin/ai/keys`, credentials, keys half of `/admin/ai/apis` | Keys, `/admin/connections/credentials` |
| Catalogue and saved operations from `/admin/ai/apis` | Tools, `/admin/ai/tools?tab=apis` |
| `/admin/connections/gmail`, `/admin/connections/health` | Rows on Status, `/admin/connections` |
| `/admin/connections/catalog` | Switches on `/jkai/sources` |

Old addresses answer 308 and keep their query (`ADMIN_ROUTE_REDIRECTS`).

## Decision log

| Decision | Chosen | Why | Undo |
|---|---|---|---|
| One store or three | Three stores, one page | Their encryption, host rules and readers differ | n/a |
| Address of Keys | Keep `/admin/connections/credentials` | Its `[id]` endpoints and most links already use it | Redirect map |
| When the register is read | Only with `?tab=apis` | Reading it can ask an OAuth provider for a token | One line in the load |
| Who sees Keys | Owner only | It lists every credential the site holds | Access catalogue |
| Backfill history | Latest only | A failure from October still read as a current fault | Limit in the load |
| Turning on one source | Its own switch | The guided setup also turns on the switch for everything | Sources page |
| Scraper | Keep | It is in regular use: 319 runs in December | n/a |

## Engines: seven tabs to four

| Old page | Now |
|---|---|
| `/admin/ops/tool-usage` | Tools, `?tab=calls` |
| `/admin/ai/approvals` | Tools, `?tab=approvals` |
| `/admin/ai/model-routing` | Models, `?tab=routing` |

| Decision | Chosen | Why |
|---|---|---|
| Tab or section | Tabs with an address | Each is read only while open, and old links land on it |
| Name of the usage tab | Calls | "Usage" is already a section in the bar above |
| Counts beside each function | Calls and failures, last 30 days | The point of the merge: see use where the tool is listed |
| What Models says about the default | It answers jobs with no model of their own | The two old pages contradicted each other, and neither was right |
