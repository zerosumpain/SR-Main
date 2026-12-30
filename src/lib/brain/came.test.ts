import { describe, expect, it } from 'vitest';
import { cameOf, cameOfWatch, hiddenFault, type PassResult } from './came';

const ok = (details?: Record<string, unknown>, summary = 'x'): PassResult => ({ outcome: 'ok', summary, details });

describe('what came of a pass', () => {
  it('is nothing for the passes that find nothing to do, so they leave no row', () => {
    expect(cameOf('household-live', ok({ companion: { written: 40 } }, 'companion: 40 written'))).toBeNull();
    expect(cameOf('daydream-observe', ok({ parents: { sent: 0, owed: 0 }, watch: { raised: 0 } }))).toBeNull();
    expect(cameOf('activity-sync', ok({ processed: 0 }))).toBeNull();
    expect(cameOf('wishlist-sweep', ok({ checked: [{ events: 0 }] }))).toBeNull();
    expect(cameOf('news-pulse', ok())).toBeNull();
    expect(cameOf('daydream-mail', { outcome: 'skipped', summary: 'nothing waiting' })).toBeNull();
    // A place or a moment with nothing to go with it: it stopped before any thinking.
    expect(cameOf('daydream-here', ok(undefined, 'somewhere new'))).toBeNull();
    expect(cameOf('daydream-here', ok({ quota: null, notes: 0 }))).toEqual({ detail: 'Nothing worth saying', made: [] });
    expect(cameOf('a-job-with-no-line', ok({ written: 3 }))).toBeNull();
  });

  it('counts what was made, and never repeats the handler’s own words', () => {
    const came = cameOf('daydream-mail', ok({ notes: { created: 2 } }, 'private words from a message'));
    expect(came?.detail).toBe('2 new notes');
    expect(came?.made).toHaveLength(2);
    expect(JSON.stringify(came)).not.toContain('private');
    expect(cameOf('household-live', ok({ alerts: { pushed: 1, whatsappSent: ['someone'] }, crossings: { written: 1 } }))?.detail).toBe('1 arrival or departure, 2 alerts sent');
  });

  it('leaves a watch quiet until it posts', () => {
    expect(cameOfWatch(ok({ suppressed: true }))).toBeNull();
    expect(cameOfWatch({ outcome: 'fired', summary: 'x', conversationId: 'c1' })?.made[0].href).toBe('/jkai?c=c1');
  });

  it('sees a fault hidden behind an outcome that reads well', () => {
    expect(hiddenFault({ errors: ['one account failed'] })).toBe(true);
    expect(hiddenFault({ routeSessionError: 'x' })).toBe(true);
    expect(hiddenFault({ labels: { error: 'the model was not there' } })).toBe(true);
    expect(hiddenFault({ errors: [], error: null, written: 3, companion: { pages: 1 } })).toBe(false);
    expect(hiddenFault(null)).toBe(false);
  });
});
