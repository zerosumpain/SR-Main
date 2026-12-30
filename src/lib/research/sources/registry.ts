/** Every place a run can look, by the id a recipe names. */
import type { SourceAdapter } from './adapter';
import { arxiv } from './arxiv';
import { caselaw } from './caselaw';
import { commons } from './commons';
import { crossref } from './crossref';
import { datagovuk } from './datagovuk';
import { doaj } from './doaj';
import { europepmc } from './europepmc';
import { factcheck } from './factcheck';
import { feeds } from './feeds';
import { gdelt } from './gdelt';
import { github, githubIssues } from './github';
import { govuk } from './govuk';
import { grounded } from './grounded';
import { hackernews } from './hackernews';
import { legislation } from './legislation';
import { npm } from './npm';
import { ons } from './ons';
import { openalex } from './openalex';
import { openlibrary } from './openlibrary';
import { openverse } from './openverse';
import { parliament } from './parliament';
import { stackexchange } from './stackexchange';
import { wayback } from './wayback';
import { web } from './web';
import { wikipedia } from './wikipedia';

export type { SourceAdapter, SourceSearchOptions } from './adapter';

export const ADAPTERS: SourceAdapter[] = [
  web, grounded,
  govuk, legislation, caselaw, parliament, ons, datagovuk,
  crossref, arxiv, europepmc, doaj, openalex,
  github, githubIssues, stackexchange, hackernews, npm,
  wikipedia, commons, openverse, openlibrary, wayback,
  gdelt, feeds, factcheck,
];

const byId = new Map(ADAPTERS.map((a) => [a.id, a]));

export function adapterFor(id: string): SourceAdapter | null {
  return byId.get(id) ?? null;
}
