import { error } from '@sveltejs/kit';
import { SOURCE_FOOTPRINT } from 'virtual:sr-source-footprint';
import { db } from '$lib/db';
import { releases } from '$lib/db/schema';
import { withPrivateFootprint } from '$lib/releases/private-footprint.server';
import { loadArchivedRepositories } from '$lib/releases/repository-archive.server';
import { getSpendBand } from '$lib/releases/spend.server';
import { isOwnerRequest } from '$lib/server/owner';
import type { PageServerLoad } from './$types';

/**
 * Where the site lives: every repository, how big it is and what it cost. Owner
 * only, locked twice like /releases/cost: most of these repositories are
 * private, and their names are part of that.
 */
export const load: PageServerLoad = async (event) => {
  if (!(await isOwnerRequest(event))) throw error(404, 'Not found');
  const [spend, archived, logged] = await Promise.all([
    getSpendBand({}),
    loadArchivedRepositories(),
    db.selectDistinct({ repo: releases.repo }).from(releases),
  ]);
  return {
    footprint: withPrivateFootprint(SOURCE_FOOTPRINT, undefined, undefined, archived),
    spend: spend.byRepository,
    released: logged.map((r) => r.repo),
  };
};
