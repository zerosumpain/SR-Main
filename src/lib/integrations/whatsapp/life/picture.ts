/**
 * What a picture of the town shows. PURE. The model may say who is there, where
 * and with what, from fixed lists; anything else it says is dropped, and what it
 * leaves out is worked out from the words. A picture can never fail an episode.
 */
import type { LifeState, Person, Tie } from './types';

export const PLACES = ['street', 'market', 'green', 'pub', 'church', 'hall', 'shop', 'home', 'carpark', 'river'] as const;
export type Place = (typeof PLACES)[number];
export const WEATHERS = ['clear', 'cloud', 'rain', 'snow', 'fog', 'wind'] as const;
export type Weather = (typeof WEATHERS)[number];
export const PROPS = ['cart', 'van', 'stall', 'bunting', 'ladder', 'dog', 'cat', 'goose', 'sheep', 'bread', 'cake', 'clipboard', 'letter', 'money', 'phone', 'flowers', 'drink', 'box', 'fire', 'trophy'] as const;
export type Prop = (typeof PROPS)[number];

export const HATS = ['none', 'cap', 'beanie', 'top', 'sun', 'chef', 'crown'] as const;
export const HAIRS = ['short', 'long', 'curly', 'bun', 'spiky', 'bald'] as const;
export const COLOURS = {
	red: '#b8452f', orange: '#d97b34', yellow: '#e2ab3b', green: '#5f8a5b', teal: '#2f7476', blue: '#3f6ea0', purple: '#7a5a92',
	pink: '#cf7d8d', brown: '#7b4f36', black: '#35323a', grey: '#8d8c8a', white: '#efe6d3', blonde: '#dcb35f', ginger: '#c4662d',
} as const;
export type Colour = keyof typeof COLOURS;

/** How a doll is painted. Only what its player asked for is stored; the rest follows from the id. */
export interface Look {
	coat?: Colour;
	hair?: (typeof HAIRS)[number];
	hairColour?: Colour;
	hat?: (typeof HATS)[number];
	glasses?: boolean;
	beard?: boolean;
}

export interface Picture {
	n: number;
	when: 'morning' | 'evening';
	title: string;
	place: Place;
	weather: Weather;
	/** Person ids, at most six. */
	there: string[];
	/** Whose move it is. */
	spot: string[];
	props: Prop[];
	/** Mood of those there, as it was, so an old picture keeps its faces. */
	faces: Record<string, number>;
}

/** The part of a person a picture needs: no secret, no want. */
export type Doll = Pick<Person, 'id' | 'player' | 'name' | 'age' | 'job' | 'home' | 'mood'> & { look?: Look };
export interface Town {
	town: string;
	people: Doll[];
	ties: Tie[];
}

export const townOf = (s: LifeState): Town => ({
	town: s.town,
	people: s.people.filter((p) => p.active).map((p) => ({ id: p.id, player: p.player, name: p.name, age: p.age, job: p.job, home: p.home, mood: p.mood, look: s.looks?.[p.id] })),
	ties: s.ties.filter((t) => [t.a, t.b].every((id) => s.people.some((p) => p.id === id && p.active))),
});

const HINTS: Record<Prop, RegExp> = {
	cart: /\b(coffee cart|cart|trolley|wheelbarrow)\b/i, van: /\b(van|lorry|truck|car|taxi|bus)\b/i, stall: /\b(stall|market)\b/i,
	bunting: /\b(bunting|fete|fair|party|wedding|festival|parade)\b/i, ladder: /\b(ladder|scaffold\w*|roof)\b/i,
	dog: /\b(dogs?|whippet|spaniel|terrier|puppy|labrador)\b/i, cat: /\b(cats?|kitten)\b/i, goose: /\b(goose|geese|ducks?|swans?|chickens?|hens?)\b/i,
	sheep: /\b(sheep|lambs?|goats?)\b/i, bread: /\b(bread|loaf|loaves|rolls?|baguettes?)\b/i, cake: /\b(cakes?|sponge|trifle)\b/i,
	clipboard: /\b(clipboard|permit|petition|licen[cs]e)\b/i, letter: /\b(letters?|envelope|note|invoice|leaflets?)\b/i,
	money: /\b(money|cash|£\d+|takings|float|wallet)/i, phone: /\b(phone|texts?|voicemail|facebook)\b/i, flowers: /\b(flowers?|bouquet|marrow|roses?)\b/i,
	drink: /\b(pint|beer|wine|tea|coffee|gin)\b/i, box: /\b(box|boxes|crate|parcel|suitcase)\b/i, fire: /\b(fire|bonfire|flames|smoke)\b/i,
	trophy: /\b(trophy|cup|prize|medal|rosette)\b/i,
};
const PLACE_HINTS: [Place, RegExp][] = [
	['carpark', /\bcar park\b/i], ['church', /\b(church|chapel|vicarage|vicar)\b/i], ['hall', /\b(hall|council|town meeting|library)\b/i],
	['pub', /\b(pub|bar|the (crown|bell|swan|red lion|plough))\b/i], ['market', /\b(market (square|day|stall)|stall|fete|fair)\b/i],
	['river', /\b(river|canal|bridge over|harbour|beach|pond)\b/i], ['green', /\b(green|park|allotments?|field|garden|cricket)\b/i],
	['shop', /\b(shop|bakery|bakehouse|cafe|café|counter|salon|office)\b/i], ['home', /\b(kitchen|front door|flat|doorstep|living room|house)\b/i],
];
const WEATHER_HINTS: [Weather, RegExp][] = [
	['snow', /\b(snow\w*|frost|ice|icy)\b/i], ['rain', /\b(rain\w*|drizzle|downpour|soaked|umbrella|puddles?)\b/i], ['fog', /\b(fog\w*|mist\w*)\b/i],
	['wind', /\b(wind|windy|gale|gust|blustery)\b/i], ['cloud', /\b(cloud\w*|grey sky|overcast|drab)\b/i],
];

const oneOf = <T extends string>(v: unknown, from: readonly T[]): T | null => (typeof v === 'string' && (from as readonly string[]).includes(v) ? (v as T) : null);
/** Where a name first comes up, or -1. First names count: that is how the prose talks. */
function firstMention(text: string, p: Person): number {
	const at = p.name.split(/\s+/).filter((w) => w.length > 2 && !/^(the|mrs|councillor|father|reverend|old|doctor)$/i.test(w)).slice(0, 1)
		.map((w) => text.search(new RegExp(`(?<!\\p{L})${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\p{L})`, 'u')));
	return at[0] ?? -1;
}

/** Settle one picture. `raw` is the model's suggestion, or anything at all. */
export function makePicture(s: LifeState, at: { n: number; when: 'morning' | 'evening'; title: string; text: string; spot: string[] }, raw?: unknown): Picture {
	const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
	const here = s.people.filter((p) => p.active);
	const said = (Array.isArray(r.there) ? r.there : []).filter((id): id is string => here.some((p) => p.id === id));
	const named = here.map((p) => ({ id: p.id, i: firstMention(at.text, p) })).filter((x) => x.i >= 0).sort((a, b) => a.i - b.i).map((x) => x.id);
	const spot = at.spot.filter((id) => here.some((p) => p.id === id));
	const there = [...new Set([...spot.slice(0, 2), ...(said.length ? said : named)])].slice(0, 6);
	if (!there.length) there.push(...here.filter((p) => p.player).slice(0, 4).map((p) => p.id));
	const props = [...new Set((Array.isArray(r.props) ? r.props : []).map((x) => oneOf(x, PROPS)).filter((x): x is Prop => !!x))];
	return {
		n: at.n, when: at.when, title: at.title,
		place: oneOf(r.place, PLACES) ?? PLACE_HINTS.find(([, re]) => re.test(at.text))?.[0] ?? 'street',
		weather: oneOf(r.weather, WEATHERS) ?? WEATHER_HINTS.find(([, re]) => re.test(at.text))?.[0] ?? 'clear',
		there, spot: spot.length > 2 ? [] : spot,
		props: (props.length ? props : PROPS.filter((k) => HINTS[k].test(at.text))).slice(0, 4),
		faces: Object.fromEntries(there.map((id) => [id, here.find((p) => p.id === id)!.mood])),
	};
}

/** "!look red coat, ginger curly hair, glasses": the words it knows, in any order. */
export function readLook(text: string, old: Look = {}): Look | null {
	const words = text.toLowerCase().replace(/gr[ae]y/g, 'grey').replace(/blond\b/g, 'blonde').replace(/[^a-z ]+/g, ' ').split(/\s+/).filter(Boolean);
	const look: Look = { ...old };
	let known = false;
	let colour: Colour | null = null;
	let no = false;
	const set = (patch: Look) => { Object.assign(look, patch); known = true; };
	for (const w of words) {
		if (w === 'no' || w === 'without') { no = true; continue; }
		if (w in COLOURS) { colour = w as Colour; continue; }
		if (/^(coat|jacket|jumper|dress|shirt|clothes)$/.test(w) && colour) { set({ coat: colour }); colour = null; }
		else if (w === 'hair') { if (no) set({ hair: 'bald' }); else if (colour) set({ hairColour: colour }); colour = null; }
		else if (/^(glasses|specs)$/.test(w)) set({ glasses: !no });
		else if (/^(beard|moustache)$/.test(w)) set({ beard: !no });
		else if (w === 'hat') set({ hat: no ? 'none' : look.hat && look.hat !== 'none' ? look.hat : 'cap' });
		else if (w === 'top' || w === 'tophat') set({ hat: 'top' });
		else if ((HAIRS as readonly string[]).includes(w)) set({ hair: w as Look['hair'] });
		else if (w !== 'none' && (HATS as readonly string[]).includes(w)) set({ hat: no ? 'none' : (w as Look['hat']) });
		else continue;
		no = false;
	}
	// A colour on its own paints the coat.
	if (colour && !known) set({ coat: colour as Colour });
	return known ? look : null;
}
