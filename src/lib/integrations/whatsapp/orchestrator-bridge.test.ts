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
vi.mock('$lib/jkai/media/storage', () => ({ saveBuffer: async () => ({ diskPath: '/x', sizeBytes: 0 }) }));

const { OrchestratorBridge } = await import('./orchestrator-bridge');
const { WHATSAPP_CONFIRM_BY_CODE, WHATSAPP_TOOL_WHITELIST } = await import('./tool-whitelist');

beforeEach(() => {
  h.turns = []; h.confirm = null; h.asked = []; h.audienceApplied = true; h.chime = false;
  h.chimeOpts = []; h.rows = [{ id: 'conv-1' }]; h.noted = [];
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

  it('caps John at the group ceiling and replies to the group, only when addressed', async () => {
    h.groups.set(GROUP, group());
    const { sent, bridge } = recorder();
    const base = { from: '447700900123', timestamp: 0, messageId: 'm', isGroup: true, groupId: GROUP, replyJid: GROUP };
    await bridge.handleMessage({ ...base, text: 'anyone fancy the pub?' });
    expect(h.turns).toHaveLength(0);
    await bridge.handleMessage({ ...base, text: 'jkai, when does it close?' });
    expect(h.turns).toHaveLength(1);
    const o = h.turns[0].options as any;
    expect(o.audience.threadPrincipalId).toBe('u_wag-120363000000000001');
    expect(o.audience.speaker).toBe('John (the owner)');
    expect(o.toolWhitelist).not.toContain('apple_calendar_list');
    expect(o.confirmByCode).toBeUndefined();
    expect(sent).toEqual([[GROUP, 'hello']]);
  });

  it('chimes in unaddressed only when the check says so', async () => {
    h.groups.set(GROUP, group({ engagement: 'chime_in' }));
    const { bridge } = recorder();
    const msg = { from: sam.number, text: 'what year did that come out?', timestamp: 0, messageId: 'm', isGroup: true, groupId: GROUP, replyJid: GROUP };
    await bridge.handleMessage(msg);
    expect(h.turns).toHaveLength(0);
    h.chime = true;
    await bridge.handleMessage(msg);
    expect(h.turns).toHaveLength(1);
  });

  it('keeps the conversation going after it has spoken, even when not addressed', async () => {
    h.groups.set(GROUP, group());
    const { sent, bridge } = recorder();
    const msg = { from: '447700900123', text: 'nowt, just introducing you to Gracie', timestamp: 0, messageId: 'm', isGroup: true, groupId: GROUP, replyJid: GROUP };
    // jkai has not spoken: an unaddressed message in an "addressed" group is only stored.
    await bridge.handleMessage(msg);
    expect(h.chimeOpts).toEqual([]);
    // jkai answered John a moment ago and John carries on: answered, with NO
    // model check — a small model once vetoed "what can you do?" here.
    h.rows = [
      { id: 'conv-1', role: 'user', content: '[John]: hey jkai', createdAt: new Date() },
      { id: 'conv-1', role: 'assistant', content: "What's up?", createdAt: new Date() },
      { id: 'conv-1', role: 'user', content: '[John]: nowt', createdAt: new Date() },
    ];
    h.chime = false;
    await bridge.handleMessage(msg);
    expect(h.chimeOpts).toEqual([]);
    expect(h.turns).toHaveLength(1);
    expect(sent).toEqual([[GROUP, 'hello']]);
    // Someone else cuts in: checked (inverse question), answered unless clearly not for jkai.
    h.rows = [...h.rows.slice(0, 2), { id: 'conv-1', role: 'user', content: '[Gracie]: hi!', createdAt: new Date() }];
    h.chime = true;
    await bridge.handleMessage(msg);
    expect(h.chimeOpts).toEqual([{ followOn: true }]);
    expect(h.turns).toHaveLength(2);
    // Follow-on off: nothing, however recent.
    h.groups.set(GROUP, group({ followOn: 'off' }));
    await bridge.handleMessage(msg);
    expect(h.turns).toHaveLength(2);
    // Never in a listen-only group.
    h.groups.set(GROUP, group({ engagement: 'listen' }));
    await bridge.handleMessage(msg);
    expect(h.turns).toHaveLength(2);
  });

  it('answers messages that arrive while it is writing once, together, afterwards', async () => {
    h.groups.set(GROUP, group());
    const { bridge } = recorder();
    const msg = { from: '447700900123', text: 'jkai, hello', timestamp: 0, messageId: 'm', isGroup: true, groupId: GROUP, replyJid: GROUP };
    await Promise.all([bridge.handleMessage(msg), bridge.handleMessage(msg), bridge.handleMessage(msg)]);
    // One turn for the first, one more covering the two that came in meanwhile.
    expect(h.turns).toHaveLength(2);
  });

  it("sends the group's personality and only its own memories, and notes new ones for that group", async () => {
    const { bridge } = recorder();
    const msg = { from: '447700900123', text: 'jkai, what should we cook?', timestamp: 0, messageId: 'm', isGroup: true, groupId: GROUP, replyJid: GROUP };
    h.groups.set(GROUP, group({ persona: 'cheeky', memory: true, instructions: 'Speak French.', replyLength: 'brief' }));
    await bridge.handleMessage(msg);
    const a = (h.turns[0].options as any).audience;
    expect(a).toMatchObject({ basePrompt: 'You are Moss.', persona: 'cheeky', memories: ['Gracie is vegan'] });
    expect(a.instructions).toMatch(/^Keep replies short[\s\S]*Speak French\.$/);
    expect(h.noted).toEqual(['u_wag-120363000000000001']);
    // Memory off: none sent, none noted.
    h.groups.set(GROUP, group({ persona: 'cheeky', memory: false }));
    await bridge.handleMessage(msg);
    expect((h.turns[1].options as any).audience.memories).toEqual([]);
    expect(h.noted).toHaveLength(1);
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
