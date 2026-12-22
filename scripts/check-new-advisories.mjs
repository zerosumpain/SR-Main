#!/usr/bin/env node
/**
 * Fail when a change ADDS a high or critical advisory to the production
 * dependencies.
 *
 * The gate used to run a plain `npm audit`, which also failed on advisories that
 * were already in master: the first pull request to touch any dependency
 * inherited every advisory published since the last one. The nightly's audit job
 * reports those, because they are nothing this change did.
 *
 * Fails closed. If the change's own graph cannot be audited this exits 1. If the
 * base's cannot, nothing is treated as already known and every advisory counts.
 *
 * Usage: node scripts/check-new-advisories.mjs <base-ref>
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const FILES = ['package.json', 'package-lock.json', '.npmrc'];
const BLOCKING = new Set(['high', 'critical']);

/**
 * One entry per advisory and package, from `npm audit --json`. `via` holds
 * advisories as objects; a string there only names another vulnerable package,
 * which has an entry of its own.
 * @param {any} report
 * @returns {Map<string, string>}
 */
export function blockingAdvisories(report) {
  const found = new Map();
  for (const entry of Object.values(report.vulnerabilities)) {
    for (const via of /** @type {any} */ (entry).via) {
      if (typeof via === 'string' || !BLOCKING.has(via.severity)) continue;
      found.set(`${via.name} ${via.url}`, `${via.severity}: ${via.name} — ${via.title} (${via.url})`);
    }
  }
  return found;
}

/**
 * @param {Map<string, string>} head
 * @param {Map<string, string>} base
 */
export function introduced(head, base) {
  return [...head].filter(([key]) => !base.has(key)).map(([, line]) => line);
}

/** @param {string} dir @param {string} label */
function audit(dir, label) {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const run = spawnSync('npm', ['audit', '--package-lock-only', '--omit=dev', '--json'], {
      cwd: dir,
      encoding: 'utf8',
      timeout: 60_000,
      maxBuffer: 64 * 1024 * 1024,
    });
    // npm exits 1 both for findings and for a failed request, so the shape of
    // the report is the evidence, not the status.
    try {
      const report = JSON.parse(run.stdout);
      if (report.vulnerabilities && !report.error) return report;
    } catch {
      /* not a report: try again */
    }
    console.log(`Audit of ${label}: attempt ${attempt}/3 gave no report.`);
  }
  return null;
}

/** @param {string} base */
function main(base) {
  const dir = mkdtempSync(join(tmpdir(), 'advisories-'));
  try {
    for (const file of FILES) if (existsSync(file)) copyFileSync(file, join(dir, file));
    const headReport = audit(dir, 'this change');
    if (!headReport) {
      console.error('::error::npm audit could not complete for this change in three attempts.');
      return 1;
    }
    const head = blockingAdvisories(headReport);

    let known = new Map();
    try {
      for (const file of FILES) {
        writeFileSync(join(dir, file), execFileSync('git', ['show', `${base}:${file}`], { maxBuffer: 64 * 1024 * 1024 }));
      }
      const baseReport = audit(dir, base);
      if (baseReport) known = blockingAdvisories(baseReport);
      else console.log(`::warning::could not audit ${base}; counting every advisory as new.`);
    } catch {
      console.log(`::warning::could not read the dependencies at ${base}; counting every advisory as new.`);
    }

    const added = introduced(head, known);
    const old = head.size - added.length;
    if (old > 0) console.log(`${old} high or critical advisories were already in ${base}; the nightly audit reports those.`);
    if (added.length > 0) {
      console.error(`::error::this change adds ${added.length} high or critical production advisories:`);
      for (const line of added) console.error(`  ${line}`);
      return 1;
    }
    console.log('No new high or critical production advisories.');
    return 0;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const base = process.argv[2];
  if (!base) {
    console.error('usage: check-new-advisories.mjs <base-ref>');
    process.exit(2);
  }
  process.exit(main(base));
}
