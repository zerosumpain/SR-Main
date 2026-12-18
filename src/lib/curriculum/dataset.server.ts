// The national curriculum dataset, held in memory on the server.
//
// nc-2028.json is generated from one pinned release by
// scripts/curriculum/build-dataset.mjs and committed; it is 1.6 MB, so it is
// imported here (server only) and pages are sent just the statements they show.
import raw from './nc-2028.json';
import type { Dataset } from './types';

export const dataset = raw as unknown as Dataset;
