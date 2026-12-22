import { githubToken, REPO_SLUG } from './issues';

/**
 * The latest finished run of nightly.yml on master, for the owner's daily alert
 * (`$lib/heartbeat/activities/nightly-suite`). Read-only. The repository and the
 * workflow are constants, like the rest of this folder.
 */
const URL = `https://api.github.com/repos/${REPO_SLUG}/actions/workflows/nightly.yml/runs?branch=master&status=completed&per_page=10`;

export interface NightlyRun {
  id: number;
  conclusion: string;
  url: string;
  finishedAt: string;
}

interface ApiRun {
  id: number;
  conclusion: string | null;
  html_url: string;
  updated_at: string;
}

/** Null when there is no run with a verdict. Throws when GitHub does not answer. */
export async function latestNightlyRun(): Promise<NightlyRun | null> {
  const res = await fetch(URL, {
    headers: {
      Authorization: `Bearer ${githubToken()}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'strange-ramblings-nightly',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`GitHub answered ${res.status} for the nightly runs`);
  const { workflow_runs: runs } = (await res.json()) as { workflow_runs: ApiRun[] };
  // A newer nightly cancels an older one, and a cancelled run says nothing.
  const run = runs.find((r) => r.conclusion && r.conclusion !== 'cancelled' && r.conclusion !== 'skipped');
  return run ? { id: run.id, conclusion: run.conclusion!, url: run.html_url, finishedAt: run.updated_at } : null;
}
