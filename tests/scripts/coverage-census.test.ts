/**
 * Coverage that nothing runs reads exactly like coverage that does.
 *
 * Two things were quietly untrue:
 *
 *   - nightly.yml said it runs "the eight *.integration.test.ts files the merge
 *     gate has never once executed". There were 42 after JKAI Chat, Intel,
 *     Canvas and workflow tests moved with their applications, and 43 with
 *     daydream's subject test (2026-10-16). The earlier
 *     count was right when it was written and nothing had re-counted since.
 *     Intel spaces had added,
 *     src/lib/jkai/intel/spaces.integration.test.ts and
 *     src/lib/news/relabel.integration.test.ts: one proves rows land in, and
 *     resolution stays inside, a person's space; the other rewrites stored rows
 *     in a rolled-back transaction. Neither means anything against a mock, so
 *     both need a real database. Intel spaces PR B added
 *     src/lib/jkai/intel/members.integration.test.ts: a real member row resolved
 *     by the real scope seam, which is the whole point of it. Access groups added
 *     src/lib/server/grants.integration.test.ts and
 *     src/routes/api/admin/access/access.integration.test.ts: permissions
 *     resolved from real group and allow-list rows (jsonb operators, principal
 *     creation, Gmail disabling), which a mocked db cannot answer. The pure
 *     halves (catalogue, effectivePermissions) run in the gate. P3 added
 *     src/lib/deepdive/research-access.integration.test.ts: real sessions of
 *     three owners through the real research guard. P4 added
 *     src/lib/daydream/notebook/notes-access.integration.test.ts: the notebook
 *     and /home, the same way. P5 added src/lib/jkai/owner-thread-isolation and
 *     conversation-scope: a member's thread never reaches the owner's
 *     background readers, and the thread routes scope to the reader. P5b added
 *     src/lib/jkai/chat/members.integration.test.ts: members of every level
 *     through the real chat routes, page load and turn cap. Daydream P4
 *     (2026-09-26) removed four with the engine they exercised: the detector
 *     snapshot, the hypothesis lifecycle + live board, and the sweep. Intel
 *     basics M1 (2026-09-27) removed two whose subjects were unreachable:
 *     src/lib/news/relabel and src/lib/rag/pipeline.
 *
 *   - tests/e2e/ holds two Playwright specs and package.json has a `test:e2e`
 *     script, but NO workflow invokes it. The lane was written because
 *     render_chart shipped broken for months without anything noticing; it has
 *     since been in exactly the state it was created to end.
 *
 * These cases do not fix either. They make the numbers load-bearing, so the
 * next drift is a failed assertion rather than a stale comment.
 */
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/**
 * Integration tests need a real database. Since 2026-12-22 pull requests run them
 * in their own CI job, one file at a time, and the nightly runs them with
 * everything else. Each self-skips if its own dependency is absent.
 *
 * The count is still pinned: `npm run gate:test` and the app builder's broker
 * leave these files out, so the suffix should be chosen, not picked up by habit.
 */
// Family places adds the isolated stop/geocoder persistence checks. The nightly
// enables them explicitly against its disposable loopback PostgreSQL service.
// Develop's own builder took its four with it on 2026-12-24.
// Decks retired 2026-10-02 took src/lib/decks/creation.integration.test.ts with them.
// Daydream "Do it for me" (act.integration) rides the same gate: the calendar,
// scheduler and Gmail are stubbed, every row it writes is real.
// Its follow-ups (follow.integration, 2026-10-05) ride it too: research worker,
// builder sidecar, watch generator, model and Home Assistant stubbed.
// The Tavily ledger (tavily-ledger.integration, 2026-10-08) writes through the
// real client with Tavily stubbed and reads back through /admin/ops/tavily's
// queries; it seeds and removes its own rows, so the empty nightly DB suits it.
// The trip store (trips/store.integration, 2026-10-13) checks plan versions are
// numbered without clashes under concurrent appends and that phone events are
// idempotent; it creates and removes its own rows under a throwaway owner.
// Approving from the app (access-requests.integration, 2026-10-19) runs the
// real allow-list trigger — installing the release's idempotent security SQL
// when the database lacks it — and creates and removes its own rows.
// Durable game rooms (games/room-store.integration, 2026-10-22) check the
// compare-and-set write, the lobby and deadline lookups and the retention
// delete against game_rooms; rows carry an id prefix and are removed each case.
// Share-link visitors (projects/share-visits.integration, 2026-10-24) check the
// upsert, the row cap and the ranked stats query against project_share_visit;
// rows hang off throwaway links under one project key, removed each case.
// Erasing a seat (games/erase-seat.integration, 2026-10-25) runs the account
// erasure's room delete beside keepErasedSeats in one transaction against
// game_rooms; rows carry an id prefix and are removed each case.
// Releases from every repository (releases/cross-repo.integration, 2026-11-08)
// prove a session links only to its own repository's release when two repos
// share a PR number, and that the owner console filters by repository; rows
// carry an id prefix and are removed each run.
// The Wildmind watch (wildmind/watch.integration, 2026-12-22) proves a death in
// the valley is told once: two watchers, a crash between telling and
// remembering, and a deploy all meet on the ledger's primary key. Its valley and
// its owner are made up, and its rows go after each test.
// A key typed into jkai's form (secrets/key-requests.integration, 2026-12-22)
// proves Main finds and answers the gate row Core writes, that a key stored
// before the form opened is told from one the form itself wrote whatever the
// server's time zone, and that what was typed is afterwards in no table except
// encrypted. Its rows are named `itest-keys…` and are removed each case.
// The daily site review (site-review/review.integration, 2026-12-23) carries one
// idea from the page chosen, through a yes and the queue, to its check thirty
// days after going live, all of it kept in settings, notes and backlog rows. The
// models, GitHub and the visit counter are faked; its rows go after the run.
// A daydream lead thought through (daydream/proposals/proposals.integration,
// 2026-12-27) goes to the engine and comes back as a proposal, a reason to leave
// it, or a failure, each written to the note under its lock. The engine and the
// phone are faked; its rows go after each test.
// jkai's records (brain/brain.integration, 2026-12-30): a quiet pass leaves no
// run, a change made through a tool is written before and after, and Hold is
// read from the table. Its rows go after the run.
// jkai's ambitions, plans, notes and round-up (brain/ambitions, plans, notes,
// roundup, whole, 2026-12-30) need the real locks: two workers and one step, a yes to a version
// that has moved on, a look claimed once. `whole` follows one made-up ambition
// from the sentence to Undo. Models, diary, mail and web are faked; they take
// turns (brain/alone.fixture), and their rows go after the run.
// Research in steps (2026-12-30) adds seven: the queue, a whole run, starting and
// steering one, the page store and its watches, making things from it, taking a
// run apart, and what a run that read private files passes on. The network and
// the models are stubbed; four of them take turns (research/test-lock.ts).
// Its tools as jkai calls them (tools/research.integration) make an eighth, and the
// old deep dive pages took two with them (artefact position and clusters).
const INTEGRATION_FILES = 60;

function tracked(pattern: string): string[] {
	return execFileSync('git', ['ls-files', pattern], { cwd: ROOT, encoding: 'utf8' })
		.split('\n')
		.filter(Boolean);
}

describe('coverage census', () => {
	it(`has exactly ${INTEGRATION_FILES} integration test files`, () => {
		const found = tracked('*.integration.test.ts');
		expect(
			found.length,
			`Integration tests run only where there is a database: CI's integration job and ` +
				`the nightly, not the local gate. If the new file needs one, update ` +
				`INTEGRATION_FILES and the count in nightly.yml; if not, drop the suffix.`
		).toBe(INTEGRATION_FILES);
	});

	it('does not let the nightly describe a count it no longer has', () => {
		const nightly = readFileSync(path.join(ROOT, '.github/workflows/nightly.yml'), 'utf8');
		const claim = /runs the (\w+|\d+) \*\.integration\.test\.ts files/.exec(nightly);
		expect(claim, 'the nightly no longer states how many integration files it runs').not.toBeNull();
		expect(claim![1]).toBe(String(INTEGRATION_FILES));
	});

	// Not "the lane must run" — wiring it needs a served app and seeded rows,
	// which is a real piece of work. This asserts only that the lane cannot
	// quietly grow while still being invoked by nothing.
	it('accounts for the Playwright lane, which no workflow invokes', () => {
		const specs = tracked('tests/e2e/*.spec.ts');
		expect(specs.length).toBe(2);

		const workflows = ['ci.yml', 'nightly.yml']
			.map((f) => readFileSync(path.join(ROOT, '.github/workflows', f), 'utf8'))
			.join('\n');
		const invoked = /test:e2e|playwright test/.test(workflows);

		// When someone wires it up, this flips and the case should become
		// "the lane runs in the nightly" instead. Until then the fact is here,
		// in a test, rather than implied by a script nobody calls.
		expect(
			invoked,
			'tests/e2e/ is now invoked by a workflow — good. Update this case to assert that instead.'
		).toBe(false);
	});
});
