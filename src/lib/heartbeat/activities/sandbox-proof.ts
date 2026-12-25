import { readFile } from 'node:fs/promises';
import { notifyOwner } from '$lib/server/notify';
import type { ActivityHandler } from '../types';

/**
 * Tell the owner when the development sandbox fails its proof after a release.
 *
 * scripts/ci-development-proof.sh runs the proof on the production host after the
 * release job has finished, so a failure turns nothing red on GitHub. It leaves
 * its result in this file. No file means this host has no sandbox.
 */
const PROOF_FILE = '/opt/sr-development/proof.json';

/** The unit is killed at 15 minutes, so a longer "running" means it died. */
const STUCK_MS = 30 * 60 * 1000;

interface Proof {
  sha: string;
  status: 'running' | 'passed' | 'failed';
  at: string;
}

export const sandboxProof: ActivityHandler = {
  name: 'sandbox-proof',
  description: 'Every half hour: reads the result of the last development sandbox proof and tells the owner, on the Deploys channel, if it failed.',
  defaultCadenceSeconds: 1800,
  defaultEnabled: true,
  defaultConfig: {},

  async run(ctx) {
    let proof: Proof;
    try {
      proof = JSON.parse(await readFile(PROOF_FILE, 'utf8')) as Proof;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return { outcome: 'skipped', summary: 'no sandbox proof on this host' };
      return { outcome: 'error', summary: `could not read the sandbox proof: ${err instanceof Error ? err.message : String(err)}`.slice(0, 200) };
    }

    const release = proof.sha.slice(0, 9);
    const stuck = proof.status === 'running' && ctx.now - Date.parse(proof.at) > STUCK_MS;
    if (proof.status !== 'failed' && !stuck) return { outcome: 'ok', summary: `the sandbox proof for ${release}: ${proof.status}` };

    const { raised } = await notifyOwner({
      category: 'deploy',
      title: 'The development sandbox failed its check',
      body: `The site is live and unaffected, but apps jkai builds may not work. Release ${release}. The next release checks again.`,
      url: '/jkai/builds',
      severity: 'warn',
      // Not keyed on the release: one fault fails every release's proof until it
      // is fixed, and keying on the sha sent 17 of these in a day.
      dedupeKey: 'sandbox-proof',
      minIntervalSeconds: 24 * 60 * 60,
    });
    return { outcome: 'ok', summary: `the sandbox proof for ${release} ${stuck ? 'never finished' : 'failed'}${raised ? ', owner told' : ''}`, details: { sha: proof.sha, raised } };
  },
};
