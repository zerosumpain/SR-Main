import type { LayoutServerLoad } from './$types';
import { isOwnerRequest } from '$lib/server/owner';
import { loadAttention } from './overview.server';

export const load: LayoutServerLoad = async (event) => {
  // Auth is handled centrally by hooks.server.ts. The marks say which accounts
  // are broken and who is waiting, so only the owner is sent them.
  if (!(await isOwnerRequest(event))) return { menuMarks: null };
  // Reading the address makes this run again on each move, so a mark clears once
  // the thing is dealt with.
  const onOverview = event.url.pathname === '/admin';
  const marks = loadAttention(onOverview).catch(() => null);
  // The overview waits for the same reading anyway. Elsewhere a held reading is
  // there at once and goes with the page; a fresh one follows when it is ready,
  // so no page waits for its menu.
  if (onOverview) return { menuMarks: await marks };
  const ready = await Promise.race([marks.then((value) => ({ value })), new Promise<null>((r) => setTimeout(r, SOON_MS, null))]);
  return { menuMarks: ready ? ready.value : marks };
};

const SOON_MS = 60;
