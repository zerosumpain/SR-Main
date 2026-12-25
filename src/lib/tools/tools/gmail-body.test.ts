import { beforeEach, describe, expect, it, vi } from 'vitest';
import { htmlToPlainText, readableBody } from '$lib/integrations/gmail/body';

const { fetchMessage, account } = vi.hoisted(() => ({
  fetchMessage: vi.fn(),
  account: { id: 3, email: 'owner@example.com', status: 'active', principalId: 'owner' },
}));
vi.mock('$lib/db', () => {
  const chain: Record<string, unknown> = {};
  for (const k of ['from', 'where', 'orderBy']) chain[k] = () => chain;
  chain.limit = async () => [account];
  return { db: { select: () => chain } };
});
vi.mock('$lib/integrations/gmail/service', () => ({
  gmailService: {
    fetchMessage,
    getAuthenticatedClient: async () => ({}),
    gmailClientFor: () => ({ users: { threads: { get: async () => ({ data: { messages: [{ id: 'm1' }] } }) } } }),
  },
}));
await import('./gmail');
const { getToolsByToolset } = await import('../registry-internal');
const run = (name: string, args: Record<string, unknown>) =>
  getToolsByToolset('gmail').find((t) => t.name === name)!.handler(args, {} as never);

const mail = (over: object) => ({ id: 'm1', threadId: 't1', labelIds: [], snippet: 's', headers: {}, attachments: [], bodyText: '', bodyHtml: '', ...over });

beforeEach(() => fetchMessage.mockReset());

describe('reading HTML mail as text', () => {
  it('keeps the words and line breaks, and drops styles, scripts and padding', () => {
    const html = '<style>.x{color:red}</style><script>bad()</script><p>Hello&nbsp;<b>Ann</b> &amp; Bob\u200c\u034f</p><div>Total: &pound;5 &lt;paid&gt;</div>';
    expect(htmlToPlainText(html)).toBe('Hello Ann & Bob\nTotal: £5 <paid>');
    expect(htmlToPlainText('<p>&amp;lt;b&amp;gt;</p>')).toBe('&lt;b&gt;');
    expect(htmlToPlainText(undefined)).toBe('');
  });

  it('prefers the plain text the sender wrote', () => {
    expect(readableBody({ bodyText: 'Plain.', bodyHtml: '<p>Rich.</p>' })).toBe('Plain.');
    expect(readableBody({ bodyText: ' \r\n', bodyHtml: '<p>Rich.</p>' })).toBe('Rich.');
  });
});

describe('the chat tools on HTML-only mail', () => {
  it('gmail_get_message returns the body, not an empty string', async () => {
    fetchMessage.mockResolvedValue(mail({ bodyHtml: '<p>Your parcel arrives on Tuesday.</p>' }));
    expect(await run('gmail_get_message', { messageId: 'm1' })).toMatchObject({ success: true, data: { bodyText: 'Your parcel arrives on Tuesday.', bodyTextLength: 31 } });
  });

  it('gmail_get_thread does too', async () => {
    fetchMessage.mockResolvedValue(mail({ bodyHtml: '<p>See you at six.</p>' }));
    expect(await run('gmail_get_thread', { threadId: 't1' })).toMatchObject({ success: true, data: { messages: [{ bodyText: 'See you at six.' }] } });
  });

  it('gmail_get_thread can leave the links out, so the terms at the bottom are kept', async () => {
    const link = `[https://cdn.example/${'x'.repeat(900)}/click]`;
    fetchMessage.mockResolvedValue(mail({ bodyText: [...Array.from({ length: 8 }, () => `Shop now ${link}`), 'Ends 30/12/2026, in store.'].join('\n') }));
    const body = async (args: object) => ((await run('gmail_get_thread', { threadId: 't1', ...args })) as { data: { messages: Array<{ bodyText: string }> } }).data.messages[0].bodyText;
    expect(await body({})).not.toContain('Ends 30/12/2026');
    expect(await body({ links: false })).toContain('Ends 30/12/2026, in store.');
    expect((await body({ maxChars: 999_999 })).length).toBeLessThan(12_100);
  });
});
