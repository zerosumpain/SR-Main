import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ anthropic: vi.fn(), openrouter: vi.fn(), image: true }));
vi.mock('@anthropic-ai/sdk', () => ({ default: Object.assign(class { messages = { create: h.anthropic }; }, { APIError: class extends Error {} }) }));
vi.mock('$lib/llm/client', () => ({ getLLMClient: async () => ({ client: { chat: { completions: { create: h.openrouter } } }, model: 'm' }) }));
vi.mock('$lib/server/models/workload-settings', () => ({ resolveWhatsAppGroupModel: async () => ({ provider: 'openrouter', modelId: 'm' }) }));
vi.mock('$lib/server/models/capabilities', () => ({ getModelCapabilities: () => ({ image: h.image }) }));
vi.mock('$lib/context/activity', () => ({ withActivity: (_: string, f: () => unknown) => f() }));

const { groupCompletion } = await import('./llm.server');
const images = [{ label: 'Picture 1:', jpeg: Buffer.from('jpeg') }];
const data = images[0].jpeg.toString('base64');
const said = (content: string) => ({ choices: [{ message: { content } }] });

beforeEach(() => {
	h.anthropic.mockReset();
	h.openrouter.mockReset();
	h.image = true;
	vi.stubEnv('WHATSAPP_GROUP_ANTHROPIC_API_KEY', 'test');
});

describe('pictures in a group call', () => {
	it('go to Anthropic as image blocks, each after its label', async () => {
		h.anthropic.mockResolvedValue({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'ok' }] });
		expect(await groupCompletion('s', 'u', { maxTokens: 9, images })).toBe('ok');
		expect(h.anthropic.mock.calls[0][0].messages[0].content).toEqual([
			{ type: 'text', text: 'Picture 1:' },
			{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data } },
			{ type: 'text', text: 'u' },
		]);
	});
	it('go to the fallback only if it can see, which still answers if it cannot', async () => {
		h.anthropic.mockRejectedValue(new Error('down'));
		h.openrouter.mockResolvedValue(said('hi'));
		await groupCompletion('s', 'u', { maxTokens: 9, images });
		expect(h.openrouter.mock.calls[0][0].messages[1].content[1]).toEqual({ type: 'image_url', image_url: { url: `data:image/jpeg;base64,${data}` } });
		h.image = false;
		expect(await groupCompletion('s', 'u', { maxTokens: 9, images })).toBe('hi');
		expect(h.openrouter.mock.calls[1][0].messages[1].content).toBe('u');
	});
	it('a description is never made up without the picture', async () => {
		h.anthropic.mockRejectedValue(new Error('down'));
		h.image = false;
		await expect(groupCompletion('s', 'u', { maxTokens: 9, images, needsImages: true })).rejects.toThrow(/cannot look/);
		expect(h.openrouter).not.toHaveBeenCalled();
	});
	it('a reply refused with pictures is tried once more without them', async () => {
		h.anthropic.mockRejectedValueOnce(new Error('declined')).mockResolvedValueOnce({ stop_reason: 'end_turn', content: [{ type: 'text', text: 'plain' }] });
		h.openrouter.mockRejectedValue(new Error('400'));
		expect(await groupCompletion('s', 'u', { maxTokens: 9, images })).toBe('plain');
		expect(h.anthropic.mock.calls[1][0].messages[0].content).toBe('u');
	});
});
