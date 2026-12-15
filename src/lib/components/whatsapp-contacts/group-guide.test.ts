import { describe, expect, it } from 'vitest';
import { PRESETS, applyPreset, describe as say, groupCommands, groupStatus, setupSteps, type GroupDraft } from './group-guide';

const FEATS = ['search', 'reactions', 'polls', 'games', 'translation', 'awards', 'recaps', 'starters'];
function draft(over: Partial<GroupDraft> = {}): GroupDraft {
	return {
		enabled: true, engagement: 'addressed', triggers: 'jkai', followOn: 'anyone', followOnMinutes: 5, chimeCooldownMinutes: 30,
		replyLength: 'normal', humour: 2, spice: 'cheeky', emoji: 'some', language: '', persona: '', roast: '', instructions: '', basePrompt: '',
		featuresOn: Object.fromEntries(FEATS.map((f) => [f, true])), unpromptedPerWeek: 2, quietStart: 22, quietEnd: 9, nudges: true,
		neverShare: '', memory: true, readOnly: false, unpromptedPaused: false, ...over,
	};
}

describe('group guide', () => {
	it('a preset sets tone but never overwrites words the owner wrote', () => {
		const next = applyPreset(draft({ persona: 'Mine.' }), PRESETS.find((p) => p.id === 'quiet')!, FEATS);
		expect(next.persona).toBe('Mine.');
		expect(next).toMatchObject({ humour: 0, unpromptedPerWeek: 0, nudges: false, engagement: 'addressed' });
		expect(next.featuresOn.starters).toBe(false);
		expect(next.featuresOn.search).toBe(true);
	});

	it('a preset fills empty boxes', () => {
		const next = applyPreset(draft(), PRESETS[0], FEATS);
		expect(next.persona).not.toBe('');
		expect(next.instructions).not.toBe('');
	});

	it('the checklist asks for roast rules only when humour is high and it speaks', () => {
		const roast = (d: GroupDraft) => setupSteps(d, { notes: 0, messages: 0 }).find((s) => s.id === 'roast')!.done;
		expect(roast(draft({ humour: 3 }))).toBe(false);
		expect(roast(draft({ humour: 1 }))).toBe(true);
		expect(roast(draft({ humour: 3, engagement: 'listen' }))).toBe(true);
	});

	it('describes an off group in one line', () => {
		expect(say(draft({ enabled: false }), {})).toHaveLength(1);
	});

	it('describes unprompted limits and quiet hours', () => {
		const text = say(draft(), {}).join(' ');
		expect(text).toContain('up to 2 conversations a week');
		expect(text).toContain('22:00 and 09:00');
		expect(say(draft({ readOnly: true }), {}).join(' ')).toContain('Read-only');
	});

	it('status reads muted before engagement', () => {
		const future = new Date(Date.now() + 3_600_000).toISOString();
		expect(groupStatus({ enabled: true, engagement: 'chime_in', readOnly: false, mutedUntil: future, unpromptedPaused: false }).label).toBe('Muted');
		expect(groupStatus({ enabled: false, engagement: 'chime_in', readOnly: false, mutedUntil: null, unpromptedPaused: false }).label).toBe('Off');
	});

	it('commands use the first trigger word and match the parser', async () => {
		const { parseCommand } = await import('$lib/integrations/whatsapp/group/action');
		const cmds = groupCommands('moss, jkai');
		expect(cmds[0].say).toBe('moss quiet');
		expect(cmds.map((c) => parseCommand(c.say, ['moss']))).toEqual(['mute', 'unmute', 'stop-unprompted', 'start-unprompted']);
	});
});
