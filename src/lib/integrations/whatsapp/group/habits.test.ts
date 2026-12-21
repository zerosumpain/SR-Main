import { describe, expect, it } from 'vitest';
import { habitLines, impression, petWords, type HabitRow } from './habits';
import { londonDue } from './prompt';
import { londonLocalToDate } from './upkeep';
import { DEFAULT_TUNING } from './tuning';
import { observations, type GroupDraft } from '$lib/components/whatsapp-contacts/group-guide';

const me = (content: string, kind = 'text'): HabitRow => ({ role: 'jkai', content, kind });
const them = (content: string, speaker = 'Meg'): HabitRow => ({ role: 'member', speaker, content, kind: 'text' });
const stuck = [
	them('morning'), me("Morning Meg. I'm still waiting on the ferry, and my patience is thin. 😏"),
	them('haha'), me("I said ferry, I meant ferry. My receipts say so. 😏"),
	them('you ok?'), me('Never better. I have a ferry to catch and my own opinions. 😏'),
	them('lovely weather'),
];

describe('habits', () => {
	it('names the subject only jkai keeps raising', () => {
		expect(petWords(stuck)).toEqual(['ferry']);
		const lines = habitLines(stuck, { emoji: 'some' }).join('\n');
		expect(lines).toMatch(/coming back to: ferry/);
		expect(lines).toMatch(/None in this message/);
		expect(lines).toMatch(/largely about yourself/);
	});
	it('lets a subject be once the group raises it', () => {
		expect(petWords([...stuck, them('is the ferry running?')])).toEqual([]);
	});
	it('says nothing about an even-handed run, or before there is one', () => {
		expect(habitLines([them('Porto was lovely'), me('It is. The river makes it.'), them('and cheap'), me('For now, anyway.')], { emoji: 'some' })).toEqual([]);
		expect(habitLines([them('hi'), me('Hello. 😏')], { emoji: 'some' })).toEqual([]);
	});
	it('leaves a game alone, and emoji where they are welcome', () => {
		expect(habitLines(stuck, { emoji: 'lots', game: true })).toEqual([]);
	});
	it('turns the numbers into fixes the owner can apply', () => {
		const i = impression([...stuck, me('The ferry again. 😏')])!;
		expect(i).toMatchObject({ replies: 4, emoji: 100, pet: ['ferry'] });
		const d = { emoji: 'some', humour: 3, replyLength: 'detailed', tuning: DEFAULT_TUNING } as GroupDraft;
		const o = observations(i, d);
		expect(o.map((x) => x.id)).toEqual(['pet', 'emoji', 'self']);
		const after = o.reduce((x, n) => n.fix!.apply(x), d);
		expect(after).toMatchObject({ emoji: 'none', humour: 2 });
		expect(after.tuning.finishedTopics).toBe('ferry');
		expect(DEFAULT_TUNING.finishedTopics).toBe('');
	});
});

describe('a date without a time', () => {
	it('is never given one', () => {
		expect(londonDue(londonLocalToDate('2027-07-12')!)).toBe('Mon, 12 Jul 2027, no time given');
		expect(londonDue(londonLocalToDate('2027-07-12T12:00')!)).toContain('12:00');
	});
});
