/** What a player can type. PURE. Everything starts with "!" except joining. */
export type LifeCommand =
	| { cmd: 'in' | 'go' | 'who' | 'me' | 'out' | 'help' | 'next' | 'again' | 'map' }
	| { cmd: 'romance'; value: 'any' | 'npc' | 'none' | null }
	| { cmd: 'veto'; name: string }
	| { cmd: 'look'; text: string }
	| { cmd: 'not'; topic: string }
	/** "! I lend her the money": an answer, without swiping. */
	| { cmd: 'say'; text: string };

export function parseLifeCommand(text: string): LifeCommand | null {
	const t = text.trim();
	if (/^i[’']?m in[.!]*$/i.test(t)) return { cmd: 'in' };
	if (!t.startsWith('!')) return null;
	const body = t.slice(1).trim();
	const [word = '', ...rest] = body.split(/\s+/);
	const arg = rest.join(' ').trim();
	switch (word.toLowerCase()) {
		case 'in': case 'go': case 'who': case 'me': case 'out': case 'help': case 'next': case 'again': case 'map':
			// "!me and Dave go halves" is an answer, not the "!me" card.
			return arg ? { cmd: 'say', text: body } : { cmd: word.toLowerCase() as 'in' };
		case 'romance': {
			const v = arg.toLowerCase();
			return { cmd: 'romance', value: v === 'any' || v === 'npc' || v === 'none' ? v : null };
		}
		case 'look': return { cmd: 'look', text: arg.slice(0, 160) };
		case 'veto': return { cmd: 'veto', name: arg.slice(0, 40) };
		case 'not': return { cmd: 'not', topic: arg.slice(0, 40) };
		default: return body ? { cmd: 'say', text: body } : null;
	}
}

export const HELP = [
	'*Other Lives: how to play*',
	'Swipe to reply to a message from the game, in your own words. Or start a message with *!*',
	'Anything else you say in here is not read by the game.',
	'',
	'*!who* who is who in town',
	'*!me* your character',
	'*!map* a picture of who is what to whom',
	'*!look red coat, curly hair, glasses* how you are painted',
	'*!veto Sam* no family or romance with Sam',
	'*!romance any*, *npc* or *none* who your character may fall for',
	'*!not spiders* keep a subject out of the story',
	'*!out* leave the game',
].join('\n');
