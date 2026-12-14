import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock DB — the bridge now does:
//   db.select().from(conversations).where(...).limit(1)  → ensureConversation lookup
//   db.insert(conversations).values(...).returning(...)   → ensureConversation create
//   db.insert(orchestratorChats).values(...)              → save message
//   db.select().from(orchestratorChats).where(...).orderBy(...) → getConversationHistory
//   db.select().from(conversations).where(...).limit(1)   → clearConversation lookup
//   db.delete(orchestratorChats).where(...)               → clearConversation delete

const mockConvId = 'conv-test-123';

const mockDbChain = {
	from: vi.fn().mockReturnThis(),
	where: vi.fn().mockReturnThis(),
	orderBy: vi.fn().mockResolvedValue([]),
	limit: vi.fn().mockResolvedValue([{ id: mockConvId }]),
};

vi.mock('$lib/db', () => ({
	db: {
		select: () => ({
			from: () => ({
				where: () => ({
					orderBy: () => mockDbChain.orderBy(),
					limit: () => mockDbChain.limit(),
				}),
			}),
		}),
		insert: () => ({
			values: () => ({
				returning: () => Promise.resolve([{ id: mockConvId }]),
			}),
		}),
		delete: () => ({
			where: () => Promise.resolve(),
		}),
	},
}));

vi.mock('$lib/db/schema', () => ({
	conversations: {},
	orchestratorChats: { id: 'id' },
	jkaiAttachments: {},
}));

vi.mock('drizzle-orm', () => ({
	and: vi.fn(),
	eq: vi.fn(),
	asc: vi.fn(),
	desc: vi.fn(),
	sql: vi.fn(),
}));

// The contacts panel: nobody but the owner is configured in these tests.
vi.mock('$lib/integrations/whatsapp/contacts.server', () => ({
	getContact: vi.fn().mockResolvedValue(null),
	getGroup: vi.fn().mockResolvedValue(null),
	noteGroupSeen: vi.fn(),
	noteParticipantSeen: vi.fn(),
}));
vi.mock('$lib/integrations/whatsapp/chime-in.server', () => ({ shouldChimeIn: vi.fn().mockResolvedValue(false) }));
vi.mock('$lib/integrations/whatsapp/shared-prompt.server', () => ({ getSharedPrompt: vi.fn().mockResolvedValue('') }));

// Mock resolveDefaultModel
vi.mock('$lib/server/models/settings', () => ({
	resolveDefaultModel: vi.fn().mockResolvedValue({
		provider: 'zai',
		modelId: 'glm-5',
		displayName: 'GLM 5',
	}),
	// The workload registry reads `getSetting` before falling through to the
	// site default, so a settings mock without it throws rather than resolving.
	getSetting: vi.fn().mockResolvedValue(null),
}));

// Mock media utilities
vi.mock('$lib/jkai/media/storage', () => ({
	saveBuffer: vi.fn().mockResolvedValue({ diskPath: '2026/04/test.jpg', sizeBytes: 1024 }),
}));

vi.mock('$lib/jkai/media/mime', () => ({
	extensionForMime: vi.fn().mockReturnValue('jpg'),
}));

// Mock general chat
const mockChatTurn = vi.fn();
vi.mock('$lib/jkai/chat/turn', () => ({
	chatTurn: (...args: unknown[]) => mockChatTurn(...args),
}));

// Mock the D2 approval-reply interceptor. The real module (via engine-resume)
// eagerly imports the whole node-registry barrel, which this test deliberately
// does not stub; the bridge only needs its {handled} contract here.
const mockHandleApprovalReply = vi.fn();
vi.mock('$lib/integrations/whatsapp/approval-inbound', () => ({
	handleApprovalReply: (...args: unknown[]) => mockHandleApprovalReply(...args),
}));

// Mock the D3 whatsapp-trigger dispatcher. The real module pulls in the engine
// barrel; the bridge only needs its { dispatched } contract here.
const mockDispatchWhatsAppWorkflow = vi.fn();
vi.mock('$lib/integrations/whatsapp/workflow-dispatch', () => ({
	dispatchWhatsAppWorkflow: (...args: unknown[]) => mockDispatchWhatsAppWorkflow(...args),
}));

// The owner is a drama number; anyone else is a stranger, allow-listed or not.
vi.mock('$lib/config/owner-number', () => ({ isOwnerNumber: (n: string) => n.replace(/\D+/g, '') === '447700900123' }));

import { OrchestratorBridge, NON_OWNER_REPLY } from '$lib/integrations/whatsapp/orchestrator-bridge';
import type { WhatsAppInboundMessage, WhatsAppSendResult } from '$lib/integrations/whatsapp/types';

type SendFn = (to: string, text: string) => Promise<WhatsAppSendResult>;

describe('OrchestratorBridge', () => {
	let bridge: OrchestratorBridge;
	let sendFn: ReturnType<typeof vi.fn>;

	beforeEach(() => {
		vi.clearAllMocks();
		sendFn = vi.fn().mockResolvedValue({ sent: true });
		bridge = new OrchestratorBridge(sendFn as unknown as SendFn);
		mockDbChain.orderBy.mockResolvedValue([]);
		mockDbChain.limit.mockResolvedValue([{ id: mockConvId }]);
		mockHandleApprovalReply.mockResolvedValue({ handled: false });
		mockDispatchWhatsAppWorkflow.mockResolvedValue({ dispatched: false });
	});

	it('refuses an allow-listed sender who is not the owner, before any turn or thread row', async () => {
		const msg: WhatsAppInboundMessage = {
			from: '447700900456',
			text: 'what is in my inbox?',
			timestamp: Date.now(),
			messageId: 'msg-stranger',
			isGroup: false,
		};
		await bridge.handleMessage(msg);
		expect(mockChatTurn).not.toHaveBeenCalled();
		expect(mockHandleApprovalReply).not.toHaveBeenCalled();
		expect(mockDispatchWhatsAppWorkflow).not.toHaveBeenCalled();
		expect(mockDbChain.limit).not.toHaveBeenCalled();
		expect(sendFn).toHaveBeenCalledWith('447700900456', NON_OWNER_REPLY);
	});

	it('detects /clear command', () => {
		expect(bridge.isResetCommand('/clear')).toBe(true);
		expect(bridge.isResetCommand('/new')).toBe(true);
		expect(bridge.isResetCommand('/CLEAR')).toBe(true);
		expect(bridge.isResetCommand('hello')).toBe(false);
	});

	it('detects /clear as a reset and does not forward to chat', async () => {
		const msg: WhatsAppInboundMessage = {
			from: '447700900123',
			text: '/clear',
			timestamp: Date.now(),
			messageId: 'msg-1',
			isGroup: false,
		};

		await bridge.handleMessage(msg);

		expect(sendFn).toHaveBeenCalledWith('447700900123', expect.stringContaining('cleared'));
		expect(mockChatTurn).not.toHaveBeenCalled();
	});

	it('sends regular messages to the Core chat turn and replies', async () => {
		mockChatTurn.mockResolvedValue({ response: 'The weather looks great today!' });

		const msg: WhatsAppInboundMessage = {
			from: '447700900123',
			text: "What's the weather like?",
			timestamp: Date.now(),
			messageId: 'msg-2',
			isGroup: false,
		};

		await bridge.handleMessage(msg);

		expect(mockChatTurn).toHaveBeenCalledWith(
			{ text: "What's the weather like?", attachments: [] },
			expect.any(Array),
			expect.objectContaining({ conversationId: mockConvId }),
		);
		expect(sendFn).toHaveBeenCalledWith('447700900123', 'The weather looks great today!');
	});

	it('handles chat turn errors gracefully', async () => {
		mockChatTurn.mockRejectedValue(new Error('LLM failed'));

		const msg: WhatsAppInboundMessage = {
			from: '447700900123',
			text: 'test',
			timestamp: Date.now(),
			messageId: 'msg-3',
			isGroup: false,
		};

		await bridge.handleMessage(msg);

		expect(sendFn).toHaveBeenCalledWith(
			'447700900123',
			'Something went wrong. Try again in a moment.',
		);
	});

	it('intercepts a handled approval reply and does not forward to chat', async () => {
		mockHandleApprovalReply.mockResolvedValue({ handled: true, reply: 'Approved ABC123.' });

		const msg: WhatsAppInboundMessage = {
			from: '447700900123',
			text: 'APPROVE ABC123',
			timestamp: Date.now(),
			messageId: 'msg-approve',
			isGroup: false,
		};

		await bridge.handleMessage(msg);

		expect(mockHandleApprovalReply).toHaveBeenCalledWith('447700900123', 'APPROVE ABC123');
		expect(sendFn).toHaveBeenCalledWith('447700900123', 'Approved ABC123.');
		expect(mockChatTurn).not.toHaveBeenCalled();
	});

	it('dispatches a matching whatsapp-trigger workflow and does not forward to chat', async () => {
		mockDispatchWhatsAppWorkflow.mockResolvedValue({ dispatched: true, workflowName: 'News Digest' });

		const msg: WhatsAppInboundMessage = {
			from: '447700900123',
			text: 'news bitcoin',
			timestamp: Date.now(),
			messageId: 'msg-wf',
			isGroup: false,
		};

		await bridge.handleMessage(msg);

		expect(mockDispatchWhatsAppWorkflow).toHaveBeenCalledWith('447700900123', 'news bitcoin');
		expect(sendFn).toHaveBeenCalledWith('447700900123', '▶ Started News Digest');
		expect(mockChatTurn).not.toHaveBeenCalled();
	});

	it('runs the approval intercept BEFORE workflow dispatch (approval wins)', async () => {
		mockHandleApprovalReply.mockResolvedValue({ handled: true, reply: '✓ Approved.' });

		const msg: WhatsAppInboundMessage = {
			from: '447700900123',
			text: 'approve ABC123',
			timestamp: Date.now(),
			messageId: 'msg-order',
			isGroup: false,
		};

		await bridge.handleMessage(msg);

		expect(mockHandleApprovalReply).toHaveBeenCalled();
		expect(mockDispatchWhatsAppWorkflow).not.toHaveBeenCalled();
		expect(mockChatTurn).not.toHaveBeenCalled();
		expect(sendFn).toHaveBeenCalledWith('447700900123', '✓ Approved.');
	});

	it('orders interceptors approval → workflow dispatch → chat for an unmatched message', async () => {
		mockChatTurn.mockResolvedValue({ response: 'Sure!' });

		const msg: WhatsAppInboundMessage = {
			from: '447700900123',
			text: 'hello there',
			timestamp: Date.now(),
			messageId: 'msg-fallthrough',
			isGroup: false,
		};

		await bridge.handleMessage(msg);

		// All three ran, in order, and chat produced the reply.
		expect(mockHandleApprovalReply).toHaveBeenCalled();
		expect(mockDispatchWhatsAppWorkflow).toHaveBeenCalledWith('447700900123', 'hello there');
		expect(mockChatTurn).toHaveBeenCalled();
		const approvalOrder = mockHandleApprovalReply.mock.invocationCallOrder[0];
		const dispatchOrder = mockDispatchWhatsAppWorkflow.mock.invocationCallOrder[0];
		const chatOrder = mockChatTurn.mock.invocationCallOrder[0];
		expect(approvalOrder).toBeLessThan(dispatchOrder);
		expect(dispatchOrder).toBeLessThan(chatOrder);
		expect(sendFn).toHaveBeenCalledWith('447700900123', 'Sure!');
	});

	it('uses replyJid for LID messages', async () => {
		mockChatTurn.mockResolvedValue({ response: 'Hello!' });

		const msg: WhatsAppInboundMessage = {
			// The service resolves a LID to the sender's number before the bridge.
			from: '447700900123',
			replyJid: '179598537011308@lid',
			text: 'Hi there',
			timestamp: Date.now(),
			messageId: 'msg-4',
			isGroup: false,
		};

		await bridge.handleMessage(msg);

		expect(sendFn).toHaveBeenCalledWith('179598537011308@lid', 'Hello!');
	});
});
