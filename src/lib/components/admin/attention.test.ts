import { describe, expect, it } from 'vitest';
import { ADMIN_SECTIONS } from '$lib/nav/admin-nav';
import { attentionOf, litElsewhere, sayMark, sectionMark, totalMark } from './attention';
import type { NeedsRow, Tone } from './needs-you';

const row = (id: string, href: string, tone: Tone): NeedsRow => ({ id, text: id, href, tone });
const section = (id: string) => ADMIN_SECTIONS.find((s) => s.id === id)!;

describe('what the menu marks', () => {
  const marks = attentionOf([
    row('connection-gmail', '/admin/connections/gmail?fix=1', 'urgent'),
    row('connection-elsewhere', 'https://example.com/keys', 'urgent'),
    row('workflow-failed', '/jkai/canvas/morning-briefing', 'action'),
    row('daydreams', '/jkai/daydreams', 'watch'),
    row('services', '#machines', 'urgent'),
  ]);

  it('files each row under the page it is put right on', () => {
    expect(marks).toEqual({
      '/admin/connections/gmail': { count: 1, tone: 'urgent' },
      '/admin/connections': { count: 1, tone: 'urgent' },
      '/jkai/canvas': { count: 1, tone: 'action' },
      '/jkai/daydreams': { count: 0, tone: 'watch' },
      '/admin': { count: 1, tone: 'urgent' },
    });
  });

  it('adds a section up from its pages and takes the worst of them', () => {
    expect(sectionMark(section('connections'), marks)).toEqual({ count: 2, tone: 'urgent' });
    expect(sectionMark(section('engines'), marks)).toEqual({ count: 1, tone: 'action' });
    expect(sectionMark(section('design'), marks)).toBeNull();
    expect(totalMark(marks)).toEqual({ count: 4, tone: 'urgent' });
    expect(totalMark({})).toBeNull();
  });

  it('never lights a section with nothing inside it lit', () => {
    expect(litElsewhere(section('engines'), marks).map((i) => i.href)).toEqual(['/jkai/canvas', '/jkai/daydreams']);
    for (const s of ADMIN_SECTIONS.filter((x) => x.items.length && sectionMark(x, marks))) {
      expect(s.items.some((i) => marks[i.href]) || litElsewhere(s, marks).length > 0, s.id).toBe(true);
    }
  });

  it('says it in words', () => {
    expect(sayMark({ count: 1, tone: 'action' })).toBe('1 thing needs you');
    expect(sayMark({ count: 3, tone: 'urgent' })).toBe('3 things need you, one or more urgent');
    expect(sayMark({ count: 0, tone: 'watch' })).toBe('worth a look');
  });
});
