/**
 * The test selector decides which tests run at gate level L2. Its failure mode
 * is asymmetric: selecting too many costs time, selecting too few lets a
 * regression through while the gate still reports success. So these tests are
 * weighted almost entirely toward "does it refuse to narrow when it should".
 */
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SELECTOR = path.join(ROOT, 'scripts/select-tests.mjs');

function select(files: string[]): { mode: string; reason: string; files: string[] } {
	const out = execFileSync('node', [SELECTOR], {
		cwd: ROOT,
		env: { ...process.env, SELECT_TESTS_FILES: files.join('\n') },
		encoding: 'utf8',
	});
	const lines = out.split('\n').filter(Boolean);
	// The list says how long it is, so one cut short is caught here and not as a missing name.
	const count = /^reason=(\d+) of \d+ test files$/.exec(lines[1] ?? '')?.[1];
	if (count) expect(lines.length - 2, 'the list was cut short').toBe(Number(count));
	return {
		mode: lines[0]?.replace('mode=', '') ?? '',
		reason: lines[1]?.replace('reason=', '') ?? '',
		files: lines.slice(2),
	};
}

describe('test selector', () => {
	it('narrows to a subset for an ordinary leaf module', () => {
		const r = select(['src/lib/jkai/code-blocks.ts']);
		expect(r.mode).toBe('selected');
		expect(r.files.length).toBeGreaterThan(0);
		expect(r.files.length).toBeLessThan(200);
		expect(r.files).toContain('src/lib/jkai/code-blocks.test.ts');
	});

	// The whole reason this selector is trustworthy. vitest's resolver drops
	// mocked modules from the dependency graph, so 127 test files here are
	// coupled to modules they never import. $lib/db alone is mocked by 75.
	it('follows vi.mock() as an edge, not just imports', () => {
		const r = select(['src/lib/db/index.ts']);
		expect(r.mode).toBe('selected');
		// A pure import graph would miss the mockers entirely and return a handful.
		expect(r.files.length).toBeGreaterThan(100);
	});

	// A registry that loads its modules for their side effects reaches them with
	// `import './x';` and nothing else — there is no `from` edge anywhere in the
	// repo. The selector was blind to that form, so changing a tool module
	// reached through the registry selected exactly the always-run baseline.
	it('follows a bare side-effect import as an edge', () => {
		const r = select(['src/lib/tools/tools/whatsapp.ts']);
		expect(r.mode).toBe('selected');
		expect(r.files).toContain('tests/lib/browser/tools.test.ts');
	});

	it('includes a changed test file itself', () => {
		const r = select(['src/lib/jkai/code-blocks.test.ts']);
		expect(r.files).toContain('src/lib/jkai/code-blocks.test.ts');
	});

	// A test that READS a source file, or spawns a process, is coupled to
	// something no import graph can see, so it runs whatever changed.
	it('always includes the filesystem-coupled tests, itself among them', () => {
		const r = select(['src/lib/jkai/code-blocks.ts']);
		expect(r.files).toContain('tests/scripts/select-tests.test.ts');
		expect(r.files).toContain('tests/scripts/ci-release-shape.test.ts');
		expect(r.files).toContain('src/lib/auth.test.ts');
		expect(r.files.length).toBeGreaterThan(80);
	});

	it('never selects integration tests — CI runs all of them in their own job', () => {
		const r = select(['src/lib/db/index.ts']);
		expect(r.files.some((f) => f.includes('.integration.test.ts'))).toBe(false);
	});

	describe('fails closed', () => {
		it('on a path outside the modelled source universe', () => {
			expect(select(['brand-new-thing/x.ts']).mode).toBe('full');
			expect(select(['README.md']).mode).toBe('full');
		});

		it('on a file extension it does not model', () => {
			expect(select(['src/lib/shaders/fog.vert.glsl']).mode).toBe('full');
		});

		it('on an empty change set', () => {
			expect(select([]).mode).toBe('full');
		});

		// Always prints a usable answer and exits 0 — callers read the mode, never
		// the status, so a non-zero exit here would fail the gate for the wrong
		// reason while a silent empty output would be read as "nothing to run".
		it('always emits a mode and exits 0', () => {
			const r = select(['does/not/exist.ts']);
			expect(['full', 'selected']).toContain(r.mode);
			expect(r.reason).toBeTruthy();
		});
	});
});
