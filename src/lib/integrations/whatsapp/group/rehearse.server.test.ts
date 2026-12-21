import { expect, it, vi } from 'vitest';
const h = vi.hoisted(() => ({ answer: '', user: '' }));
vi.mock('./llm.server', () => ({ groupCompletion: async (_s: string, u: string) => { h.user = u; return h.answer; } }));
const { rehearse } = await import('./rehearse.server');
const run = (answer: string) => {
	h.answer = answer;
	return rehearse({ group: { name: 'G', memory: true, tuning: { blockedTerms: 'Acme' } } as never, rows: [], sources: { notes: [], agreements: [], episodes: [] }, speaker: 'John', text: 'what do you think?' });
};
it('answers the message, and says what the guard would have stopped', async () => {
	expect(await run('{"reply":"I like it."}')).toMatchObject({ messages: ['I like it.'], stopped: [] });
	expect(h.user).toContain('John]: what do you think?');
	expect((await run('{"reply":"Ask Acme."}')).stopped).toHaveLength(1);
	expect(await run('{"reply":null,"search":"ferry times"}')).toMatchObject({ messages: [], search: 'ferry times' });
});
