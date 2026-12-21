import { describe, it, expect, vi, beforeEach } from 'vitest';

const h = vi.hoisted(() => ({
  turns: [] as Array<{ options: Record<string, unknown> }>,
  confirm: null as null | { tool: string; args: Record<string, unknown>; prompt: string },
  asked: [] as unknown[][],
  audienceApplied: true,
  contacts: new Map<string, unknown>(),
  groups: new Map<string, unknown>(),
  chime: false,
  chimeOpts: [] as unknown[],
  rows: [{ id: 'conv-1' }] as unknown[],
  memChat: 'u_wag-120363000000000001',
  noted: [] as string[],
  // The group engine, faked: what it was asked to record and answer.
  recorded: [] as string[],
  replies: [] as Array<{ speaker: string; speakerReadOnly: boolean }>,
  flow: [] as Array<{ role: string; content: string; createdAt: Date }>,
  command: false,
}));

/** Any drizzle chain, resolving to `rows` when awaited. */
function chain(rows: unknown[]): unknown {
  const p: unknown = new Proxy(() => {}, {
    get: (_t, k) => (k === 'then' ? (res: (v: unknown) => void) => res(rows) : () => p),
  });
  return p;
}

vi.mock('$lib/db', () => ({
  db: { select: () => chain(h.rows), insert: () => chain([{ id: 'msg-1' }]), delete: () => chain([]) },
}));
vi.mock('$lib/jkai/chat/turn', () => ({
  chatTurn: vi.fn(async (_input: unknown, _history: unknown, options: Record<string, unknown>) => {
    h.turns.push({ options });
    return { response: 'hello', memory: null, confirm: h.confirm, audienceApplied: options.audience ? h.audienceApplied : false };
  }),
}));
vi.mock('$lib/server/models/workload-settings', () => ({
  resolveChatTurnModel: async () => ({ provider: 'openrouter', modelId: 'test/model' }),
}));
vi.mock('./inbound-intercept', () => ({ interceptOwnerInbound: async () => ({ handled: false }) }));
vi.mock('$lib/config/owner-number', () => ({ isOwnerNumber: (n: string) => n === '447700900123' }));
vi.mock('./reply-code.server', () => ({
  askForReplyCode: async (...a: unknown[]) => {
    h.asked.push(a);
    return 'Reply 4831 within 5 minutes to confirm:\nTurn it off?\nAnything else cancels it.';
  },
}));
vi.mock('./contacts.server', () => ({
  getContact: async (n: string) => h.contacts.get(n) ?? null,
  getGroup: async (j: string) => h.groups.get(j) ?? null,
  noteGroupSeen: vi.fn(async () => {}),
  noteParticipantSeen: vi.fn(async () => {}),
}));
vi.mock('./chime-in.server', () => ({
  shouldChimeIn: async (_recent: unknown, opts?: unknown) => {
    h.chimeOpts.push(opts ?? null);
    return h.chime;
  },
}));
vi.mock('./chat-memory.server', () => ({
  listChatMemories: async (chat: string) => (chat === h.memChat ? [{ content: 'Gracie is vegan' }] : []),
  noteChatMemories: vi.fn(async (chat: string) => { h.noted.push(chat); }),
}));
vi.mock('./shared-prompt.server', () => ({ getSharedPrompt: async () => 'You are Moss.' }));
vi.mock('./group/engine.server', () => ({
  GroupEngine: class {
    async record(_g: unknown, _m: unknown, speaker: string) { h.recorded.push(speaker); }
    async handleCommand() { return h.command; }
    async looked() {}
    async reply(_g: unknown, ctx: { speaker: string; speakerReadOnly: boolean }) { h.replies.push(ctx); }
    async flowRows() { return h.flow; }
  },
}));
vi.mock('$lib/jkai/media/storage', () => ({ saveBuffer: async () => ({ diskPath: '/x', sizeBytes: 0 }) }));

const { OrchestratorBridge } = await import('./orchestrator-bridge');
const { WHATSAPP_CONFIRM_BY_CODE, WHATSAPP_TOOL_WHITELIST } = await import('./tool-whitelist');

beforeEach(() => {
  h.turns = []; h.confirm = null; h.asked = []; h.audienceApplied = true; h.chime = false;
  h.chimeOpts = []; h.rows = [{ id: 'conv-1' }]; h.noted = [];
  h.recorded = []; h.replies = []; h.flow = []; h.command = false;
  h.contacts.clear(); h.groups.clear();
});

const GROUP = '120363000000000001@g.us';
const group = (over: Record<string, unknown> = {}) => ({
  jid: GROUP, name: 'Pub', enabled: true, engagement: 'addressed', ceiling: 'guest', capabilities: {}, triggers: ['jkai'], neverShare: '', ...over,
});
const sam = { number: '447700900456', alias: 'Sam', tier: 'guest', capabilities: {}, neverShare: '' };

function recorder() {
  const sent: Array<[string, string]> = [];
  const bridge = new OrchestratorBridge(async (to, text) => { sent.push([to, text]); return { sent: true }; });
  return { sent, bridge };
}

describe('shared-audience turns (contacts and groups)', () => {
  it("runs a guest's DM on their own thread with only the guest tools, and never a reply code", async () => {
    h.contacts.set(sam.number, sam);
    const { sent, bridge } = recorder();
    await bridge.handleMessage({ from: sam.number, text: 'what is the weather?', timestamp: 0, messageId: 'm', isGroup: false, pushName: 'Sammy' });
    expect(h.turns).toHaveLength(1);
    const o = h.turns[0].options as any;
    expect(o.audience).toMatchObject({ threadPrincipalId: 'u_wa-447700900456', speaker: 'Sam' });
    expect(o.toolWhitelist).toEqual(o.audience.allow);
    expect(o.toolWhitelist).toContain('research_web_search');
    expect(o.toolWhitelist).not.toContain('gmail_search');
    expect(o.confirmByCode).toBeUndefined();
    expect(sent).toEqual([[sam.number, 'hello']]);
  });

  it('withholds the reply when Core did not apply the audience', async () => {
    h.contacts.set(sam.number, sam);
    h.audienceApplied = false;
    const { sent, bridge } = recorder();
    await bridge.handleMessage({ from: sam.number, text: 'hi', timestamp: 0, messageId: 'm', isGroup: false });
    expect(h.turns).toHaveLength(1);
    expect(sent).toEqual([]);
  });

  it('runs every group message on the group engine, never on Core', async () => {
    h.groups.set(GROUP, group({ engagement: 'chime_in' }));
    h.chime = true;
    const { sent, bridge } = recorder();
    const base = { timestamp: 0, messageId: 'm', isGroup: true, groupId: GROUP, replyJid: GROUP };
    await bridge.handleMessage({ ...base, from: '447700900123', text: 'jkai, when does it close?' });
    await bridge.handleMessage({ ...base, from: sam.number, text: 'what year did that come out?' });
    expect(h.turns).toHaveLength(0);
    expect(sent).toEqual([]);
    expect(h.recorded).toEqual(['John (the owner)', "someone not in John's contacts"]);
    expect(h.replies).toHaveLength(2);
  });

  it('records every message, and answers only when addressed in an "addressed" group', async () => {
    h.groups.set(GROUP, group());
    const { bridge } = recorder();
    const base = { from: '447700900123', timestamp: 0, messageId: 'm', isGroup: true, groupId: GROUP, replyJid: GROUP };
    await bridge.handleMessage({ ...base, text: 'anyone fancy the pub?' });
    expect(h.recorded).toHaveLength(1);
    expect(h.replies).toHaveLength(0);
    await bridge.handleMessage({ ...base, text: 'jkai, when does it close?' });
    expect(h.replies).toEqual([expect.objectContaining({ speaker: 'John (the owner)', speakerReadOnly: false })]);
  });

  it('chimes in unaddressed only when the check says so, on the group model', async () => {
    h.groups.set(GROUP, group({ engagement: 'chime_in' }));
    const { bridge } = recorder();
    const msg = { from: sam.number, text: 'what year did that come out?', timestamp: 0, messageId: 'm', isGroup: true, groupId: GROUP, replyJid: GROUP };
    await bridge.handleMessage(msg);
    expect(h.replies).toHaveLength(0);
    h.chime = true;
    await bridge.handleMessage(msg);
    expect(h.replies).toHaveLength(1);
    expect(h.chimeOpts).toEqual([{ groupModel: true }, { groupModel: true }]);
  });

  it('keeps the conversation going after it has spoken, even when not addressed', async () => {
    h.groups.set(GROUP, group());
    const { bridge } = recorder();
    const msg = { from: '447700900123', text: 'nowt, just introducing you to a friend', timestamp: 0, messageId: 'm', isGroup: true, groupId: GROUP, replyJid: GROUP };
    await bridge.handleMessage(msg);
    expect(h.chimeOpts).toEqual([]);
    expect(h.replies).toHaveLength(0);
    // jkai answered John a moment ago and John carries on: answered, no model check.
    h.flow = [
      { role: 'user', content: '[John]: hey jkai', createdAt: new Date() },
      { role: 'assistant', content: "What's up?", createdAt: new Date() },
      { role: 'user', content: '[John]: nowt', createdAt: new Date() },
    ];
    await bridge.handleMessage(msg);
    expect(h.chimeOpts).toEqual([]);
    expect(h.replies).toHaveLength(1);
    // Someone else cuts in: checked (inverse question).
    h.flow = [...h.flow.slice(0, 2), { role: 'user', content: '[Sam]: hi!', createdAt: new Date() }];
    h.chime = true;
    await bridge.handleMessage(msg);
    expect(h.chimeOpts).toEqual([{ followOn: true, groupModel: true }]);
    expect(h.replies).toHaveLength(2);
    // Follow-on off: nothing, however recent.
    h.groups.set(GROUP, group({ followOn: 'off' }));
    await bridge.handleMessage(msg);
    expect(h.replies).toHaveLength(2);
    // Never in a listen-only group (still recorded).
    h.groups.set(GROUP, group({ engagement: 'listen' }));
    const before = h.recorded.length;
    await bridge.handleMessage({ ...msg, text: 'jkai?' });
    expect(h.replies).toHaveLength(2);
    expect(h.recorded.length).toBe(before + 1);
  });

  it('a muted group answers only when addressed', async () => {
    h.groups.set(GROUP, group({ engagement: 'chime_in', engine: { mutedUntil: new Date(Date.now() + 3_600_000) } }));
    h.chime = true;
    const { bridge } = recorder();
    const base = { from: sam.number, timestamp: 0, messageId: 'm', isGroup: true, groupId: GROUP, replyJid: GROUP };
    await bridge.handleMessage({ ...base, text: 'what year was that?' });
    expect(h.replies).toHaveLength(0);
    await bridge.handleMessage({ ...base, text: 'jkai what year was that?' });
    expect(h.replies).toHaveLength(1);
  });

  it('a listen-only group never answers commands either', async () => {
    h.groups.set(GROUP, group({ engagement: 'listen' }));
    h.command = true;
    const { bridge } = recorder();
    const spy = vi.fn();
    (bridge as any).groupEngine.handleCommand = spy;
    await bridge.handleMessage({ from: '447700900123', text: 'jkai quiet', timestamp: 0, messageId: 'm', isGroup: true, groupId: GROUP, replyJid: GROUP });
    expect(spy).not.toHaveBeenCalled();
  });

  it('a command is answered by the engine and nothing else runs', async () => {
    h.groups.set(GROUP, group());
    h.command = true;
    const { bridge } = recorder();
    await bridge.handleMessage({ from: '447700900123', text: 'jkai quiet', timestamp: 0, messageId: 'm', isGroup: true, groupId: GROUP, replyJid: GROUP });
    expect(h.replies).toHaveLength(0);
  });

  it("tells the engine when the speaker is a contact John made read-only", async () => {
    h.groups.set(GROUP, group());
    h.contacts.set(sam.number, { ...sam, tier: 'trusted', readOnly: true });
    const { bridge } = recorder();
    await bridge.handleMessage({ from: sam.number, text: 'jkai, book us a table', timestamp: 0, messageId: 'm', isGroup: true, groupId: GROUP, replyJid: GROUP });
    expect(h.replies).toEqual([expect.objectContaining({ speaker: 'Sam', speakerReadOnly: true })]);
  });

  it("never sends a group's memories in a contact's DM", async () => {
    h.contacts.set(sam.number, { ...sam, persona: 'formal' });
    const { bridge } = recorder();
    await bridge.handleMessage({ from: sam.number, text: 'hi', timestamp: 0, messageId: 'm', isGroup: false });
    expect((h.turns[0].options as any).audience).toMatchObject({ persona: 'formal', memories: [] });
    expect(h.noted).toEqual([]);
  });

  it('admits the owner, configured contacts and enabled groups only', async () => {
    const { bridge } = recorder();
    expect(await bridge.admit({ from: '447700900123' })).toBe(true);
    expect(await bridge.admit({ from: sam.number })).toBe(false);
    h.contacts.set(sam.number, sam);
    expect(await bridge.admit({ from: sam.number })).toBe(true);
    expect(await bridge.admit({ from: sam.number, groupId: GROUP })).toBe(false);
    h.groups.set(GROUP, group());
    expect(await bridge.admit({ from: sam.number, groupId: GROUP })).toBe(true);
    h.contacts.set(sam.number, { ...sam, tier: 'blocked' });
    expect(await bridge.admit({ from: sam.number, groupId: GROUP })).toBe(false);
    expect(await bridge.admit({ from: '447700900123', groupId: GROUP })).toBe(true);
  });
});

describe('OrchestratorBridge', () => {
  it('runs every WhatsApp turn on the explicit WhatsApp tool list', async () => {
    const sent: string[] = [];
    const bridge = new OrchestratorBridge(async (_to, text) => { sent.push(text); return { success: true } as never; });
    await bridge.handleMessage({ from: '447700900123', text: 'what is on tomorrow?', timestamp: 0, messageId: 'm', isGroup: false });

    expect(h.turns).toHaveLength(1);
    expect(h.turns[0].options.toolWhitelist).toEqual([...WHATSAPP_TOOL_WHITELIST]);
    expect(h.turns[0].options.toolWhitelist).not.toContain('build_create');
    expect(h.turns[0].options.toolWhitelist).not.toContain('ha_call_service');
    // The envelope tells Core which overlay to answer in: plain and short.
    expect(h.turns[0].options.envelope).toEqual({ surface: 'whatsapp' });
    expect(sent).toEqual(['hello']);
    // The confirm-by-code tools travel apart from the whitelist.
    expect(h.turns[0].options.confirmByCode).toEqual([...WHATSAPP_CONFIRM_BY_CODE]);
    expect(h.asked).toHaveLength(0);
  });

  it('asks for a reply code, bound to the sender and the thread, when Core froze a call', async () => {
    h.confirm = { tool: 'ha_call_service', args: { domain: 'light' }, prompt: 'Turn it off?' };
    const sent: string[] = [];
    const bridge = new OrchestratorBridge(async (_to, text) => { sent.push(text); return { success: true } as never; });
    await bridge.handleMessage({ from: '447700900123', text: 'lights off', timestamp: 0, messageId: 'm', isGroup: false });
    expect(h.asked).toEqual([['447700900123', 'conv-1', h.confirm]]);
    expect(sent).toEqual(['hello\n\nReply 4831 within 5 minutes to confirm:\nTurn it off?\nAnything else cancels it.']);
  });
});
