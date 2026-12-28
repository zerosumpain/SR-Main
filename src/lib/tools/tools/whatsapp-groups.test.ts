import { describe, expect, it, vi } from 'vitest';

const at = new Date('2026-01-02T10:00:00Z');
vi.mock('$lib/integrations/whatsapp/contacts.server', () => ({
  listContactsAndGroups: async () => ({ contacts: [], groups: [
    { jid: '1203@g.us', name: 'Sunday Riders', enabled: true, lastSeenAt: at },
    { jid: '1204@g.us', name: 'Sunday Lunch', enabled: false, lastSeenAt: null },
  ] }),
}));
const asked: unknown[] = [];
vi.mock('$lib/integrations/whatsapp/group/store.server', () => ({
  recentMessages: async (chat: string, n: number) => (asked.push([chat, n]), [
    { role: 'member', speaker: 'Ada', number: '447700900123', content: 'Ring me on +44 7700 900123 about the bridge at 10:30', kind: 'text', createdAt: at },
    { role: 'member', speaker: 'Bo', number: null, content: '👍', kind: 'reaction', createdAt: at },
    { role: 'jkai', speaker: '', number: null, content: 'Noted.', kind: 'text', createdAt: at },
  ]),
  listEpisodes: async () => [{ endedAt: at, summary: 'They planned the bridge ride.', topics: ['ride'], highlights: [] }],
  listAgreements: async () => [{ what: 'Ride to the bridge', who: ['Ada'], dueAt: at, place: '', open: '', kind: 'plan' }],
}));
const { tools } = await import('$lib/tools/registry-internal');
const { withoutNumbers } = await import('./whatsapp-groups');
const { WHATSAPP_READ_TOOLS } = await import('$lib/integrations/whatsapp/tool-whitelist');
const { MEMBER_SAFE_TOOLS } = await import('$lib/tools/invoke-contract');
const tool = tools.find((t) => t.name === 'whatsapp_groups')!;
const run = (args: Record<string, unknown>, principalId = 'owner') => tool.handler(args, { emit: () => {}, principalId });

describe('whatsapp_groups', () => {
  it('is the owner\'s read, and never offered on WhatsApp or to a member', async () => {
    expect(tool.effect).toBe('read');
    expect((WHATSAPP_READ_TOOLS as readonly string[]).includes('whatsapp_groups')).toBe(false);
    expect(MEMBER_SAFE_TOOLS.includes('whatsapp_groups')).toBe(false);
    expect((await run({}, 'u_member')).success).toBe(false);
    expect(asked).toHaveLength(0);
  });
  it('lists the groups, and asks which when a name fits two', async () => {
    expect((await run({ group: '' })).data).toMatchObject({ groups: [{ name: 'Sunday Riders', on: true }, { name: 'Sunday Lunch', on: false }] });
    expect((await run({ group: 'sunday' })).error).toMatch(/2 groups match/);
    expect((await run({ group: 'chess' })).error).toMatch(/No group matches/);
  });
  it('gives one group with no phone number in it', async () => {
    const r = await run({ group: 'riders' });
    expect(JSON.stringify(r.data)).not.toMatch(/7700/);
    expect(r.data).toMatchObject({ messages: [{ who: 'Ada', text: 'Ring me on (number) about the bridge at 10:30' }, { who: 'jkai' }], diary: [{ topics: ['ride'] }], agreed: [{ what: 'Ride to the bridge' }] });
    expect(asked).toEqual([['u_wag-1203', 30]]);
    expect((await run({ group: 'riders', about: 'bridge' })).data).toMatchObject({ messages: [{ who: 'Ada' }] });
  });
  it('takes out numbers, and leaves dates and times', () => {
    expect(withoutNumbers('07700 900123, 0044 7700-900-123')).toBe('(number), (number)');
    expect(withoutNumbers('meet 10:30 on 2 Jan, £120, 53.2 miles')).toBe('meet 10:30 on 2 Jan, £120, 53.2 miles');
  });
});
