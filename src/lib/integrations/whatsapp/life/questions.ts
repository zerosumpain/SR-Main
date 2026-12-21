/** What the game asks before it writes anyone a life. PURE. */
import type { CastingQuestion } from './types';

export const OPEN_QUESTIONS = [
	'Your sister borrows £500 and buys a kayak. What do you do?',
	'You find a wallet with £300 and a gym card in it. The photo is of someone you went to school with and never liked. Now what?',
	'You can open one small business on the high street. What is it, and why does it nearly fail in the first month?',
	'It is 2am and there is a knock at the door. Who do you hope it is, and who is it really?',
	'You have been put in charge of the town fete. What do you ban, and what do you insist on?',
	'A friend asks you to lie for them, and will not say why. What do you say?',
	'What would your neighbours complain about, and would they be right?',
	'You win £20,000. Where has it gone by Christmas?',
	'What is the pettiest grudge you could see yourself keeping for ten years?',
	'Someone leaves you a house, on one condition. What condition would make you say no?',
	'You have to give up one: your phone, your best friend, or ever being right in an argument. Which?',
	'What are you secretly certain you would be brilliant at?',
];

export const PEER_QUESTIONS = [
	'Who here would be first to join a cult?',
	'Who here would be running the town within a year?',
	'Who here is most likely to have a second family?',
	'Who here would you ring if you had to move a body?',
	'Who here would marry someone after three weeks?',
];

export const ROMANCE_OPTIONS = ['With anyone in the story', 'Only with made-up people', 'No romance for me'] as const;
export const ROMANCE_QUESTION = 'Can your character have a love life? (Never explicit. No answer means no.)';

/** Four open questions, one vote about each other, and the romance question. Each season starts further down the lists. */
export function castingQuestions(season: number, names: readonly string[]): CastingQuestion[] {
	const open = Array.from({ length: 4 }, (_, i) => OPEN_QUESTIONS[((season - 1) * 4 + i) % OPEN_QUESTIONS.length]);
	const q = (kind: CastingQuestion['kind'], text: string, options: string[] = []): CastingQuestion => ({ kind, text, options, answers: {} });
	return [
		q('open', open[0]),
		q('open', open[1]),
		q('peer', PEER_QUESTIONS[(season - 1) % PEER_QUESTIONS.length], [...names]),
		q('open', open[2]),
		q('open', open[3]),
		q('romance', ROMANCE_QUESTION, [...ROMANCE_OPTIONS]),
	];
}
