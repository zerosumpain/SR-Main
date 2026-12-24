// The reading half of `moments_search`: SR-Jkai-Core's photo notes, owner's
// space only. Read-only over the shared database, as $lib/intel-client/read is.
import { and, eq } from 'drizzle-orm';
import { db } from '$lib/db';
import { intelNotes } from '$lib/db/schema';
import { OWNER_SPACE } from '$lib/intel-client/scope';
import { photosDisplay, type WireAsset } from './photos';
import { MomentArgError, compactMoment, countBy, matchMoments, parseMomentQuery, toMomentRow, type MomentRow } from './moments';
import type { PhotoResult } from './photos.server';

const PHOTOS_EACH = 3;

export async function momentsSearchTool(args: Record<string, unknown>): Promise<PhotoResult> {
  let q;
  try {
    q = parseMomentQuery(args);
  } catch (err) {
    if (err instanceof MomentArgError) return { success: false, error: `moments_search: ${err.message}` };
    throw err;
  }
  const rows = await db
    .select({ metadata: intelNotes.metadata })
    .from(intelNotes)
    .where(and(eq(intelNotes.source, 'photos'), eq(intelNotes.spaceId, OWNER_SPACE), eq(intelNotes.graphState, 'admitted')));
  const all = rows.map((r) => toMomentRow(r.metadata)).filter((m): m is MomentRow => m !== null);
  const found = matchMoments(all, q);
  const shown = found.slice(0, q.limit);
  const span = all.length ? { from: all.reduce((a, m) => (m.start < a ? m.start : a), all[0].start).slice(0, 10), to: all.reduce((a, m) => (m.start > a ? m.start : a), all[0].start).slice(0, 10) } : null;
  const data = {
    total: found.length,
    returned: shown.length,
    // Over everything that matched, not only the rows listed.
    peopleOften: countBy(found, (m) => m.people, 10),
    placesOften: countBy(found, (m) => (m.place ? [m.place] : []), 10),
    moments: shown.map(compactMoment),
    covers: span,
    ...(found.length ? {} : { note: 'No run of photos with a named person matched. apple_calendar_list reads the calendar itself, and photo_search finds photos nobody is named in.' }),
    url: '/drive?tab=connections',
  };
  // Drawn beside the reply; the model never sees them.
  const assets = shown.flatMap((m) =>
    m.sampleAssetIds.slice(0, PHOTOS_EACH).map((id): WireAsset => ({
      id, takenAt: m.start, location: { city: m.city, country: m.country } as WireAsset['location'], people: m.people.map((name) => ({ id: name, name })),
    })),
  );
  const display = photosDisplay(assets, { caption: 'Moments', total: found.length });
  return display ? { success: true, data, display } : { success: true, data };
}
