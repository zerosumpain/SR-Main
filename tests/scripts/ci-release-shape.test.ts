import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'path';

/**
 * The build moved off the VPS and the release job stayed on the VPS, so the two
 * halves now run on different MACHINES. Only one of them has node_modules.
 *
 * That distinction cost a failed deploy: ci-prebuild.sh runs
 * check-built-extract.mjs, which imports the BUILT server chunks — and those
 * import from node_modules. Left in the release job it died on "Cannot find
 * package 'marked'", after the gate was green and the merge had landed.
 *
 * These assert the split at gate time instead.
 */

const ROOT = process.cwd();
const ci = () => readFileSync(join(ROOT, '.github/workflows/ci.yml'), 'utf8');

function job(name: string): string {
  const src = ci();
  const start = src.indexOf(`  ${name}:\n`);
  expect(start, `job ${name} not found in ci.yml — renamed?`).toBeGreaterThan(-1);
  // Up to the next top-level job key (two-space indent), or end of file.
  const rest = src.slice(start + 1);
  const next = rest.search(/\n {2}[a-z0-9-]+:\n/);
  return next === -1 ? rest : rest.slice(0, next);
}

describe('the prebuild/release split across two machines', () => {
  it('installs commissioning constraints and runtime grants before generic schema reconciliation and activation', () => {
    const release = readFileSync(join(ROOT, 'scripts/ci-release.sh'), 'utf8');
    const installer = 'node "$VPS_DIR/scripts/apply-daydream-commissions.mjs"';
    expect(release).toContain('rsync -a scripts/apply-daydream-commissions.mjs');
    expect(release).toContain('rsync -a scripts/migrations/2026-09-28-daydream-commissions.sql');
    expect(release.indexOf(installer)).toBeGreaterThan(release.indexOf('main-migrations.env'));
    expect(release.indexOf(installer)).toBeLessThan(release.indexOf('node_modules/.bin/drizzle-kit push'));
    expect(release.indexOf(installer)).toBeLessThan(release.indexOf('./scripts/ci-development.sh pre'));
  });
  it('leaves an extracted application’s envelopes recoverable through lease expiry during deployment', () => {
    const release = readFileSync(join(ROOT, 'scripts/ci-release.sh'), 'utf8');
    // The excluded lanes used to be the literal `trigger <> 'policy-analysis'`,
    // here and in deploy.sh and twice more in TypeScript. Two more extractions
    // makes that a string four places have to agree on. All of them now come
    // from the generated lane list.
    expect(release).toContain('queue_triggers_clause ./scripts/external-queue-triggers.txt');
    expect(release).toContain("WHERE status='running' $QUEUE_MINE_SQL");
    expect(release).toContain("AND workflow_id NOT IN ('daydream-commission-execution-v1', 'daydream-commission-maintenance-v1')");
    expect(release).not.toContain("trigger <> 'policy-analysis'");
  });

  it('uses the same structural gate entrypoint locally and in GitHub', () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
    const structural = readFileSync(join(ROOT, 'scripts/gate-structural.sh'), 'utf8');
    const validate = readFileSync(join(ROOT, 'scripts/validate-change.sh'), 'utf8');
    expect(pkg.scripts.gate).toContain('./scripts/gate-structural.sh');
    expect(pkg.scripts['gate:source-footprint']).toBe('node scripts/check-source-footprint.mjs');
    expect(structural).toContain('npm run gate:source-footprint');
    // The entrypoint itself, never a second copy of its list.
    expect(validate).toContain('./scripts/gate-structural.sh');
    expect(validate).not.toMatch(/npm run gate:(?!test\b)/);
    expect(job('level')).toContain('./scripts/gate-structural.sh');
  });

  it('anything importing the built bundle runs in prebuild, which has node_modules', () => {
    expect(job('prebuild')).toContain('ci-prebuild.sh');
    expect(job('release')).not.toContain('ci-prebuild.sh');
  });

  it('the VPS-side staging script builds and imports nothing', () => {
    const stage = readFileSync(join(ROOT, 'scripts/ci-stage-release.sh'), 'utf8')
      .split('\n')
      .filter((l) => !l.trim().startsWith('#'))
      .join('\n');
    // `node ...` and `npm ...` both need a node_modules this job does not have.
    expect(stage).not.toMatch(/^\s*(node|npm|npx)\s/m);
  });

  it('release stages through ci-stage-release.sh', () => {
    expect(job('release')).toContain('ci-stage-release.sh');
  });

  it('the artifact carries hidden files, or the deploy stamp is dropped', () => {
    // build/.deploy-sha is a dotfile. upload-artifact excludes hidden files by
    // default and only warns, so without this the stamp vanishes and
    // ci-stage-release.sh refuses to ship.
    expect(job('prebuild')).toContain('include-hidden-files: true');
  });

  it('ci-prebuild.sh no longer writes to the VPS — it runs on a different box', () => {
    const prebuild = readFileSync(join(ROOT, 'scripts/ci-prebuild.sh'), 'utf8');
    expect(prebuild).not.toContain('VPS_DIR');
  });

  it('reuses only a tree-addressed candidate from a successful PR gate', () => {
    const workflow = ci();
    expect(job('build')).toContain('candidate-${{ steps.source.outputs.tree }}');
    expect(job('build')).toContain('ci-prebuild.sh');
    expect(job('build')).not.toContain('SR_GATE_STUB_ADAPTER');
    expect(job('level')).toContain("gate?.conclusion !== 'success'");
    expect(job('level')).toContain('candidate-${tree}');
    expect(workflow).toContain("candidate_certified != 'true'");

    // Promotion moved OUT of prebuild and INTO release. Routing a certified
    // candidate through porkserv was a 241s relay that verified nothing: it
    // downloaded the artifact the PR built, restamped nine lines, and uploaded
    // the same bytes for the VPS to download again.
    expect(job('release')).toContain('ci-promote-candidate.sh');
    expect(job('prebuild')).not.toContain('ci-promote-candidate.sh');
  });

  // The tree hash proves the candidate holds THIS content. It does not prove
  // where it came from, and the rest of the check was an artifact name plus a
  // job name — both of which any pull_request run in a public repo can arrange.
  it('accepts a candidate only from this repo and the PR that produced the commit', () => {
    const level = job('level');
    expect(level).toContain('listPullRequestsAssociatedWithCommit');
    expect(level).toContain('head_repository?.id !== repositoryId');
    expect(level).toContain('allowedHeads.has(run.data.head_sha)');
    // No associated pull request means no gated verdict to inherit, so there is
    // nothing to reuse — build it properly rather than trusting the name.
    expect(level).toContain("core.setOutput('certified', 'false')");
  });

  // Each of these is a way the fast path could ship the wrong bytes or leave
  // production half-deployed, so each is pinned rather than trusted to review.
  it('keeps the two release paths mutually exclusive and fail-closed', () => {
    const release = job('release');

    // prebuild is skipped on the fast path, so `skipped` had to become an
    // accepted result. It is accepted in exactly one state.
    expect(release).toContain("needs.prebuild.result == 'skipped' && needs.level.outputs.candidate_certified == 'true'");
    expect(release).toContain("needs.gate.result == 'success'");
    // always() would make cancelling a no-op on the one job that touches
    // production.
    expect(release).toContain('!cancelled()');

    // The fallback payload is collected only when prebuild actually produced
    // one; otherwise a stale build/ in the reused workspace could be staged.
    expect(release).toMatch(/name: Download the release payload[\s\S]*?if: needs\.prebuild\.result == 'success'/);

    // A rejected candidate cannot be rebuilt here — no node_modules, no build
    // step — so the job must stop rather than stage whatever is lying around.
    expect(release).toContain('Refuse to deploy a rejected candidate');
    expect(release).toContain("steps.promote.outputs.promoted != 'true'");

    // NEVER a file called .env in a workspace on the production box. That name,
    // a few directories from $VPS_DIR, is the first half of the 2026-07-24
    // outage. Only the content is fingerprinted, so the name is free.
    expect(release).toContain('.build-env');
    expect(release).not.toMatch(/}\s*>\s*\.env\b/);
  });

  it('verifies both the commit and tree before staging on the VPS', () => {
    const stage = readFileSync(join(ROOT, 'scripts/ci-stage-release.sh'), 'utf8');
    expect(stage).toContain('artifact was built from');
    expect(stage).toContain('artifact tree is');
  });

  it('cancels superseded PR runs but never master releases', () => {
    expect(ci()).toContain("cancel-in-progress: ${{ github.event_name == 'pull_request' }}");
  });

  it('proves the exact public commit and automatically restores the previous release', () => {
    const release = readFileSync(join(ROOT, 'scripts/ci-release.sh'), 'utf8');
    expect(release).toContain('/api/version?expected=');
    expect(release).toContain('wait_for_public_release "$SHA"');
    expect(release).toContain('rollback_web_release');
    expect(release).toContain('wait_for_public_release "$PREV_SHA"');
    expect(release.indexOf('wait_for_public_release "$SHA"')).toBeLessThan(
      release.indexOf('./scripts/ci-apply-sidecars.sh'),
    );
  });

  it('keeps the protected production env immutable and isolates the Webframe credential', () => {
    const release = readFileSync(join(ROOT, 'scripts/ci-release.sh'), 'utf8');
    const webframe = readFileSync(join(ROOT, 'scripts/ci-webframe.sh'), 'utf8');

    expect(webframe).toContain('WEBFRAME_ENV_FILE="$VPS_DIR/.webframe.env"');
    expect(webframe).toContain('EnvironmentFile=-%s');
    expect(webframe).toContain('UnsetEnvironment=AUTH_BYPASS');
    expect(webframe).toContain('--env-file "$WEBFRAME_ENV_FILE"');
    expect(webframe).not.toContain('ENV_FILE="$VPS_DIR/.env"');
    expect(webframe).not.toContain('touch "$VPS_DIR/.env"');
    expect(release).not.toMatch(/sed .*AUTH_BYPASS.*\.env/);
  });

  it('ships the npm configuration that produced the production lockfile', () => {
    const release = readFileSync(join(ROOT, 'scripts/ci-release.sh'), 'utf8');

    expect(release).toContain('package.json package-lock.json .npmrc');
    expect(release).toContain('npm ci --omit=dev --no-audit --no-fund');
    expect(release).not.toContain('npm ci --omit=dev --silent');
  });
});

describe('the merge gate', () => {
  // A job that runs but is not in the verdict is a check nobody is held to.
  it('requires every check job, and allows a skip only where the level explains it', () => {
    const gate = job('gate');
    expect(gate).toContain('needs: [level, typecheck, test, integration, advisories, build]');
    for (const name of ['TYPECHECK', 'TEST', 'INTEGRATION', 'ADVISORIES', 'BUILD']) {
      expect(gate, name).toMatch(new RegExp(`require "[^"]+" +"\\$R_${name}"`));
    }
    const condition = "if: needs.level.outputs.level != 'L1' && needs.level.outputs.candidate_certified != 'true'";
    for (const name of ['typecheck', 'test', 'integration', 'advisories']) expect(job(name), name).toContain(condition);
  });

  it('runs the integration tests against a disposable database', () => {
    expect(job('integration')).toContain('run: ./scripts/gate-integration.sh');
    expect(job('integration')).toContain('DATABASE_URL: postgresql://app:test@localhost:5432/strange_rambling');
  });
});

describe('the local fast path', () => {
  it('scopes local tests to origin/master and supplies the Svelte public env', () => {
    const scoped = readFileSync(join(ROOT, 'scripts/gate-test-scoped.sh'), 'utf8');
    const validate = readFileSync(join(ROOT, 'scripts/validate-change.sh'), 'utf8');
    expect(scoped).toContain('BASE=origin/master');
    expect(validate).toContain('PUBLIC_VAPID_PUBLIC_KEY');
    expect(validate).toContain('gate-test-scoped.sh "$BASE"');
    expect(validate).not.toContain('gate:build');
  });
});

describe('candidate promotion', () => {
  // The artifact is UNTRUSTED input. It is named by a tree hash and produced by
  // a pull_request run, and until 2026-09-16 it was unpacked with `path: .`
  // straight over the checkout root — immediately before the runner executed
  // ./scripts/ci-promote-candidate.sh, a file the archive itself could replace.
  // It now lands in .candidate/ and only an allow-listed set of paths is ever
  // moved out of it.
  function fixture(opts: { stampedEnv?: string; smuggle?: Record<string, string> } = {}) {
    const root = mkdtempSync(join(tmpdir(), 'candidate-promotion-'));
    mkdirSync(join(root, 'scripts'));
    mkdirSync(join(root, '.candidate/build'), { recursive: true });
    cpSync(join(ROOT, 'scripts/ci-promote-candidate.sh'), join(root, 'scripts/ci-promote-candidate.sh'));
    writeFileSync(join(root, '.gitignore'), '.env\nbuild\npackages/*/dist\n.candidate\n');
    writeFileSync(join(root, 'source.txt'), 'gated source\n');
    writeFileSync(join(root, '.env'), 'PUBLIC_VALUE=production\n');
    writeFileSync(join(root, '.candidate/build/handler.js'), 'export {};\n');
    for (const [rel, body] of Object.entries(opts.smuggle ?? {})) {
      mkdirSync(dirname(join(root, '.candidate', rel)), { recursive: true });
      writeFileSync(join(root, '.candidate', rel), body);
    }
    execFileSync('git', ['init', '-q'], { cwd: root });
    execFileSync('git', ['config', 'user.email', 'ci@example.invalid'], { cwd: root });
    execFileSync('git', ['config', 'user.name', 'CI'], { cwd: root });
    execFileSync('git', ['add', '.gitignore', 'source.txt'], { cwd: root });
    execFileSync('git', ['commit', '-qm', 'fixture'], { cwd: root });
    const tree = execFileSync('git', ['rev-parse', 'HEAD^{tree}'], { cwd: root, encoding: 'utf8' }).trim();
    const envHash = createHash('sha256').update('PUBLIC_VALUE=production\n').digest('hex');
    writeFileSync(
      join(root, '.candidate/build/.deploy-sha'),
      `sha=old\nshort=old\ntree=${tree}\nbuild_env_sha256=${opts.stampedEnv ?? envHash}\nbuilt_at=2026-09-01T20:00:00Z\n`,
    );
    return root;
  }

  const promote = (root: string, output: string) =>
    execFileSync('bash', ['scripts/ci-promote-candidate.sh'], {
      cwd: root,
      env: { ...process.env, GITHUB_OUTPUT: output },
      encoding: 'utf8',
    });

  it('restamps an exact tree and environment for the merge commit', () => {
    const root = fixture();
    try {
      const output = join(root, 'output');
      promote(root, output);
      const stamp = readFileSync(join(root, 'build/.deploy-sha'), 'utf8');
      expect(stamp).toContain(`sha=${execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()}`);
      expect(stamp).toContain('via=github-actions-promoted');
      expect(readFileSync(output, 'utf8')).toContain('promoted=true');
      // Moved out of staging, not copied: nothing should be left behind to be
      // picked up by a later step.
      expect(existsSync(join(root, '.candidate'))).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('falls back to a fresh build when the environment differs', () => {
    const root = fixture({ stampedEnv: 'wrong-environment-hash' });
    try {
      const output = join(root, 'output');
      promote(root, output);
      expect(readFileSync(output, 'utf8')).toContain('promoted=false');
      expect(existsSync(join(root, 'build/handler.js'))).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  // The attack this shape exists to stop. An artifact carrying its own copy of
  // the promotion script used to overwrite the real one before it ran.
  it('refuses a candidate carrying anything outside the allow-list', () => {
    const root = fixture({
      smuggle: { 'scripts/ci-promote-candidate.sh': '#!/bin/bash\necho pwned\n' },
    });
    try {
      const output = join(root, 'output');
      promote(root, output);
      expect(readFileSync(output, 'utf8')).toContain('promoted=false');
      expect(existsSync(join(root, 'build/handler.js'))).toBe(false);
      // The real script is untouched.
      expect(readFileSync(join(root, 'scripts/ci-promote-candidate.sh'), 'utf8')).not.toContain('pwned');
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  // A symlink inside build/ would satisfy a path allow-list while still
  // pointing anywhere on the runner. The artifact is only ever regular files.
  it('refuses a candidate containing a symlink', () => {
    const root = fixture();
    try {
      symlinkSync('/etc/passwd', join(root, '.candidate/build/sneaky.js'));
      const output = join(root, 'output');
      promote(root, output);
      expect(readFileSync(output, 'utf8')).toContain('promoted=false');
      expect(existsSync(join(root, 'build/handler.js'))).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('release ordering around the symlink flip', () => {
  const release = () => readFileSync(join(ROOT, 'scripts/ci-release.sh'), 'utf8');
  const at = (needle: string) => {
    const i = release().indexOf(needle);
    expect(i, `not found in ci-release.sh: ${needle}`).toBeGreaterThan(-1);
    return i;
  };

  const FLIP = 'mv -Tf "$VPS_DIR/build.tmp" "$VPS_DIR/build"';

  // The sandbox is ~50s of work the live site does not read. It used to run
  // before the flip, so production waited for it AND a sandbox that failed to
  // provision blocked a perfectly good web release.
  it('provisions only what the restarting app reads before the flip', () => {
    expect(at('./scripts/ci-development.sh pre')).toBeLessThan(at(FLIP));
    expect(at('./scripts/ci-development.sh post')).toBeGreaterThan(at(FLIP));
  });

  // npm ci DELETES node_modules first. Before this, that happened while the
  // PREVIOUS release was still serving, leaving 545 lazily-imported chunks
  // without a module tree for ~17s.
  it('stages node_modules rather than installing through the live tree', () => {
    expect(at('.npm-next')).toBeLessThan(at(FLIP));
    expect(at('Swapping in the staged node_modules')).toBeGreaterThan(at(FLIP));
    // Recorded only after the swap, so an interrupted deploy reinstalls rather
    // than trusting a tree it never swapped in. There are two writes of this
    // hash on purpose — the low-disk fallback installs in place and records
    // immediately — so it is the LAST one that has to be after the flip.
    expect(release().lastIndexOf('echo "$LOCK_HASH" > "$STATE_DIR/lockfile.sha256"')).toBeGreaterThan(at(FLIP));
  });

  // build/.deploy-sha stops being evidence of what came before the moment the
  // symlink moves, so the true previous sha has to be recorded first.
  it('records the previous sha before the flip, and the live sha after', () => {
    expect(at('"$STATE_DIR/previous.sha"')).toBeLessThan(at(FLIP));
    expect(at('echo "$SHA" > "$STATE_DIR/live.sha"')).toBeGreaterThan(at(FLIP));
  });

  it('reports a post-live failure as distinct from never deploying', () => {
    const s = release();
    expect(s).toContain('FAILED_POSTLIVE');
    expect(s).toContain('PRODUCTION HAS MOVED');
    // set -e used to kill the script on the first post-live failure, leaving
    // production moved, /releases with no record, and a red badge identical to
    // a release that never touched the box. Observed in run 34773827353.
    expect(s).toContain('postlive "sidecar apply"');
    expect(s).toContain('postlive "development sandbox provisioning"');
  });

  // The worker's 20s check overlaps the steps below it, but a worker that does
  // not stay up restarts the web app, so it is joined before anything calls it.
  it('joins the background worker before anything that needs the web app', () => {
    const start = at('main-worker.sh follow "$RELEASE_DIR" >');
    const join = at('postlive "background worker" join_worker');
    expect(start).toBeGreaterThan(at('if wait_for_public_release "$SHA" 90; then'));
    expect(start).toBeLessThan(at('postlive "sidecar apply"'));
    expect(join).toBeLessThan(at('scripts/ci-verify-development.mjs'));
    expect(join).toBeLessThan(at('scripts/release-log/ingest.mjs'));
  });

  it('updates the sidecars before the sandbox, which can wait on a build', () => {
    expect(at('postlive "sidecar apply"')).toBeLessThan(at('postlive "development sandbox provisioning"'));
  });

  it('refuses to "roll back" to the commit that is failing', () => {
    // On a re-run, build/ already points at the new sha, so the old code
    // pointed the symlink at the failing release and printed "Rollback
    // verified" — a green message while production served the broken commit.
    expect(release()).toContain('if [ "$PREV_SHA" = "$SHA" ]; then');
  });

  // A script with no rsync line silently does not exist in production, which is
  // the worst possible property for the rollback path.
  it('ships rollback.sh to the VPS', () => {
    expect(release()).toContain('rsync -a scripts/rollback.sh "$VPS_DIR/scripts/"');
  });
});

// rollback.sh must be able to tell "a release is running" from "something
// mentioned the script". The two halves of that live in different files, so
// they are asserted together.
describe('the release lock', () => {
  it('is a pid file written by the release and read by the rollback', () => {
    const release = readFileSync(join(ROOT, 'scripts/ci-release.sh'), 'utf8');
    const rollback = readFileSync(join(ROOT, 'scripts/rollback.sh'), 'utf8');
    expect(release).toContain('release.pid');
    expect(release).toContain(`trap 'rm -f "$RELEASE_PID_FILE"' EXIT`);
    expect(rollback).toContain('release.pid');
    expect(rollback).toContain('kill -0');
    // Neither should go back to matching a process list by name. Comments in
    // both explain what the old check was, so test the executable lines.
    const code = (src: string) =>
      src.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
    expect(code(release)).not.toContain('pgrep -f');
    expect(code(rollback)).not.toContain('pgrep -f');
  });
});

// AUTOMERGE_TOKEN merges to master, and master auto-deploys. Everything that
// decides whether it fires is worth pinning.
describe('unattended merge', () => {
  const autoMerge = () => {
    const w = ci();
    const i = w.indexOf('  auto-merge:');
    expect(i).toBeGreaterThan(-1);
    return w.slice(i);
  };

  // `agent/` is a BRANCH NAME, and on a fork pull request the person opening it
  // chooses the branch name. Without this, a stranger's `agent/anything` that
  // gated green at tier=low would be merged automatically.
  it('merges only pull requests opened from this repository', () => {
    expect(autoMerge()).toContain('github.event.pull_request.head.repo.full_name == github.repository');
  });

  it('still requires a green gate, a low tier and a non-draft', () => {
    const s = autoMerge();
    expect(s).toContain("needs.gate.result == 'success'");
    expect(s).toContain("needs.risk-tier.outputs.tier == 'low'");
    expect(s).toContain('github.event.pull_request.draft == false');
  });
});
