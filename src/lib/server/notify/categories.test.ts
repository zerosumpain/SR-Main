import { describe, it, expect } from 'vitest';
import { NOTIFICATION_CATEGORIES, categoryOf, isKnownCategory } from './categories';

describe('the notification catalogue', () => {
  it('gives every category a label and a sentence a person can read', () => {
    for (const category of NOTIFICATION_CATEGORIES) {
      expect(category.id).toMatch(/^[a-z][a-z-]*$/);
      expect(category.label.length).toBeGreaterThan(0);
      // The description is what the phone's settings screen shows under the
      // switch. A category with no description is a switch with no meaning.
      expect(category.description.length).toBeGreaterThan(10);
      expect(category.minIntervalSeconds).toBeGreaterThanOrEqual(0);
    }
  });

  it('has no duplicate ids', () => {
    const ids = NOTIFICATION_CATEGORIES.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('holds health to a three-hour floor', () => {
    // John's number, from the brief. The watcher polls every fifteen minutes;
    // this is the only thing that makes that safe.
    const health = categoryOf('health');
    expect(health.minIntervalSeconds).toBe(3 * 60 * 60);
    expect(health.native).toBe(true);
    // And it does NOT default to WhatsApp — a figure that moves all day would
    // otherwise arrive there all day, which is the behaviour being replaced.
    expect(health.whatsapp).toBe(false);
  });

  it('keeps every existing WhatsApp alert on WhatsApp by default', () => {
    // The routing table is new; the behaviour it replaces is not. Anything that
    // reached WhatsApp before this existed must keep reaching it until somebody
    // decides otherwise on the settings screen.
    for (const id of ['build', 'deploy', 'uptime', 'intel', 'system']) {
      expect(categoryOf(id).whatsapp).toBe(true);
    }
    // `chat` is the exception, and deliberately so: those alerts went through
    // the empty push shim and reached nothing at all, and chat already
    // escalates to WhatsApp by another path.
    expect(categoryOf('chat').whatsapp).toBe(false);
    expect(categoryOf('chat').native).toBe(true);
  });

  it('tells you about connections that need you on both channels, reminding every 12 hours', () => {
    // A lapsed sign-in is the one alert that is useless late: the 06:45-only
    // WhatsApp it replaced let a Gmail token that died at 07:40 go 23 hours
    // unnoticed. Phone AND WhatsApp, and the floor is the reminder cadence.
    const connections = categoryOf('connections');
    expect(connections.id).toBe('connections');
    expect(connections.label).toBe('Connections that need you');
    expect(connections.whatsapp).toBe(true);
    expect(connections.native).toBe(true);
    expect(connections.minIntervalSeconds).toBe(12 * 60 * 60);
  });

  it('sends daydream notes to the phone only, floored per note', () => {
    // The think loop's delivery. Off WhatsApp since 2026-11-10, and a floor that only means
    // anything per dedupe key — the loop passes each note's own key, so the
    // second note of a cycle is not throttled by the first.
    const daydream = categoryOf('daydream');
    expect(daydream.id).toBe('daydream');
    expect(daydream.native).toBe(true);
    expect(daydream.whatsapp).toBe(false);
    expect(daydream.minIntervalSeconds).toBeGreaterThanOrEqual(60 * 60);
  });

  it('keeps drive on the phone only, unthrottled, word for word as Core has it', () => {
    // Core raises it with an sr:// url, which the WhatsApp text would turn
    // into a dead link; and Core maps an unknown category to `system`, so the
    // entry must be identical in both catalogues (build map §2.5).
    expect(categoryOf('drive')).toEqual({
      id: 'drive', label: 'Drive', description: 'Attachments saved from important mail, and what jkai found in them.',
      whatsapp: false, native: true, minIntervalSeconds: 0,
    });
  });

  it('keeps Wildmind on the phone only, with no floor to swallow a death', () => {
    // A tap opens the app's own page by an sr:// url, which WhatsApp would
    // turn into a dead link; and each death has a ledger row of its own.
    expect(categoryOf('wildmind')).toMatchObject({ id: 'wildmind', whatsapp: false, native: true, minIntervalSeconds: 0 });
  });

  it('answers for a category it has never heard of rather than throwing', () => {
    // A caller raising an alert is already in the middle of something going
    // wrong. A typo in a category name must not become a second failure.
    expect(categoryOf('does-not-exist').id).toBe('system');
    expect(isKnownCategory('does-not-exist')).toBe(false);
    expect(isKnownCategory('health')).toBe(true);
  });

  it('leaves event-shaped categories unthrottled', () => {
    // A build result and a deploy failure are events, not readings. Suppressing
    // the second one loses information rather than noise.
    for (const id of ['build', 'deploy', 'uptime', 'intel', 'chat']) {
      expect(categoryOf(id).minIntervalSeconds).toBe(0);
    }
  });
});
