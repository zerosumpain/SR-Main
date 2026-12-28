#!/usr/bin/env node
/**
 * Every repository of the owner's, straight from GitHub, as the list behind the
 * release log and /releases/repositories. A new one joins by existing; one that
 * is archived, deleted or still empty leaves by itself.
 *
 *   gh repo list <owner> --limit 500 --json name,url,description,homepageUrl,isArchived,isEmpty \
 *     | node scripts/site-repositories.mjs --labels <labels.json> [--slugs]
 *
 * The labels are optional and private: a nicer name, what it is for, where it is
 * live, and the id an archived row was remembered by. They name nothing that
 * GitHub does not list. Used by the two nightly and hourly jobs on porkserv.
 */
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** Fewer than this is a bad answer from GitHub, not a tidy-up. */
const FEWEST = 7;
/** @param {unknown} url */
const web = (url) => (typeof url === 'string' && /^https:\/\//.test(url) ? url : null);
/** What a description says first, short enough for a row. @param {string | null | undefined} text */
const brief = (text) => (text ?? '').trim().split(/(?<=[.!?])\s|:\s|\s—\s/)[0].replace(/\.$/, '').slice(0, 90);

/**
 * @typedef {{ name: string, url: string, description?: string | null, homepageUrl?: string | null, isArchived: boolean, isEmpty: boolean }} Listed
 * @typedef {{ id: string, name: string, url: string, role: string, liveUrl?: string }} Entry
 */

/**
 * SR-Main is left out: it measures itself, and records its own releases.
 * @param {Listed[]} listed
 * @param {Entry[]} [labels]
 * @returns {Entry[]}
 */
export function siteRepositories(listed, labels = []) {
  if (!Array.isArray(listed) || listed.length < FEWEST) throw new Error(`GitHub listed ${Array.isArray(listed) ? listed.length : 'no'} repositories, which cannot be right.`);
  const known = new Map(labels.map((l) => [l.url.toLowerCase().split('/').pop(), l]));
  const ids = new Set(['main']);
  return listed
    .filter((r) => !r.isArchived && !r.isEmpty && r.name !== 'SR-Main')
    .map((r) => {
      const label = known.get(r.name.toLowerCase());
      const id = label?.id ?? r.name.toLowerCase();
      if (ids.has(id)) throw new Error(`Two repositories would share the id ${id}.`);
      ids.add(id);
      const liveUrl = web(label?.liveUrl) ?? web(r.homepageUrl);
      return { id, name: label?.name ?? r.name, url: r.url, role: label?.role ?? (brief(r.description) || r.name), ...(liveUrl ? { liveUrl } : {}) };
    })
    .sort((a, b) => a.id.localeCompare(b.id));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const at = process.argv.indexOf('--labels');
  const labels = at < 0 ? [] : JSON.parse(readFileSync(process.argv[at + 1], 'utf8'));
  const all = siteRepositories(JSON.parse(readFileSync(0, 'utf8')), labels);
  process.stdout.write(process.argv.includes('--slugs') ? all.map((r) => `${r.url.split('github.com/')[1]}\n`).join('') : `${JSON.stringify(all, null, 2)}\n`);
}
