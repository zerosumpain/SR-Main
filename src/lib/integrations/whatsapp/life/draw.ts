/**
 * The town, drawn: SVG from ./picture. PURE, and the same on the page and in the
 * group. The dolls are painted pegs, all of the same wood, because the game does
 * not know what anybody looks like and should not guess.
 */
import { COLOURS, HAIRS, type Colour, type Doll, type Look, type Picture, type Place, type Prop, type Town, type Weather } from './picture';
import type { Tie } from './types';

export const W = 1200;
export const H = 900;
const INK = '#2c2933';
const WOOD = '#e9c79a';
const CREAM = '#f7ecd6';
const FONT = `font-family="TownFont, 'DM Sans', sans-serif"`;

const esc = (t: string) => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const hash = (t: string) => { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const pick = <T>(from: readonly T[], seed: string): T => from[hash(seed) % from.length];
const f = (n: number) => Math.round(n * 10) / 10;
const g = (x: number, y: number, s: number, body: string) => `<g transform="translate(${f(x)} ${f(y)}) scale(${f(s * 100) / 100})">${body}</g>`;
/** The name people use: "Councillor Irene Bampton" is Irene. */
const short = (n: string) => n.split(/\s+/).filter((w) => !/^(the|mrs?|ms|miss|councillor|mayor|father|reverend|rev|old|doctor|dr)\.?$/i.test(w))[0] ?? n;
/** Text that is made smaller, never cut, to fit. */
const label = (t: string, x: number, y: number, size: number, max: number, fill = INK, weight = 700) => {
	const fit = Math.min(size, max / Math.max(1, t.length * 0.56));
	return `<text x="${f(x)}" y="${f(y)}" ${FONT} font-size="${f(fit)}" font-weight="${weight}" fill="${fill}" text-anchor="middle">${esc(t)}</text>`;
};

// ── dolls ───────────────────────────────────────────────────────────────────

const COATS: Colour[] = ['red', 'teal', 'yellow', 'purple', 'green', 'blue', 'orange', 'pink', 'brown', 'grey', 'black', 'white'];
const HAIR_COLOURS: Colour[] = ['brown', 'black', 'blonde', 'ginger'];

function lookOf(p: Doll): Required<Look> {
	const i = Number(p.id.slice(1)) || 1;
	const job = p.job.toLowerCase();
	return {
		// Players take the coats in order, so no two of the first dozen match.
		coat: p.player ? COATS[(i - 1) % COATS.length] : pick(['grey', 'brown', 'green', 'blue', 'black'] as Colour[], `c${p.id}${p.name}`),
		hair: pick(HAIRS.slice(0, 5), `h${p.id}${p.name}`),
		hairColour: p.age >= 60 ? 'grey' : pick(HAIR_COLOURS, `k${p.id}${p.name}`),
		hat: /\b(baker|chef|cook)\b/.test(job) ? 'chef' : /\b(farmer|gardener)\b/.test(job) ? 'sun' : 'none',
		glasses: hash(`g${p.id}${p.name}`) % 4 === 0,
		beard: false,
		...p.look,
	};
}

/** One peg doll, 100 wide and 220 tall, standing on (0, 0). */
export function doll(p: Doll, mood = p.mood, cross = false): string {
	const k = lookOf(p);
	const coat = COLOURS[k.coat];
	const hair = COLOURS[k.hairColour];
	const size = p.age < 4 ? 0.45 : p.age < 13 ? 0.65 : p.age < 17 ? 0.85 : 1;
	const back = k.hair === 'long' ? `<path d="M-40-172c0-52 80-52 80 0v58c-10 10-70 10-80 0z" fill="${hair}"/>` : k.hair === 'bun' ? `<circle cx="0" cy="-216" r="17" fill="${hair}"/>` : k.hair === 'curly' ? [-36, -22, 0, 22, 36].map((x) => `<circle cx="${x}" cy="${-188 - (36 - Math.abs(x)) * 0.5}" r="17" fill="${hair}"/>`).join('') : '';
	const cap = `<path d="M-36-172c-2-50 74-50 72 0c-14-8-22-10-36-10s-22 2-36 10z" fill="${hair}"/>`;
	const front = k.hair === 'bald' ? '' : k.hair === 'spiky' ? `<path d="M-36-172l-4-28 16 10 4-24 16 16 10-22 10 22 18-12-2 22 8 16c-24-18-52-18-76 0z" fill="${hair}"/>` : cap;
	const hats: Record<string, string> = {
		none: '',
		cap: `<path d="M-36-184c0-34 72-34 72 0h24c4 8-4 8-10 8h-86z" fill="${coat}" stroke="${INK}" stroke-opacity=".25" stroke-width="2"/>`,
		beanie: `<path d="M-37-180c0-44 74-44 74 0z" fill="${coat}"/><rect x="-40" y="-188" width="80" height="14" rx="7" fill="${CREAM}"/><circle cx="0" cy="-218" r="9" fill="${CREAM}"/>`,
		top: `<rect x="-26" y="-240" width="52" height="54" rx="3" fill="${INK}"/><rect x="-44" y="-192" width="88" height="10" rx="5" fill="${INK}"/><rect x="-26" y="-204" width="52" height="8" fill="${coat}"/>`,
		sun: `<ellipse cx="0" cy="-186" rx="58" ry="11" fill="#dcb768"/><path d="M-30-188c0-38 60-38 60 0z" fill="#e6c67d"/>`,
		chef: `<rect x="-27" y="-206" width="54" height="24" fill="#fff"/><circle cx="-20" cy="-214" r="17" fill="#fff"/><circle cx="20" cy="-214" r="17" fill="#fff"/><circle cx="0" cy="-222" r="20" fill="#fff"/>`,
		crown: `<path d="M-30-184v-34l15 16 15-22 15 22 15-16v34z" fill="#e2ab3b" stroke="#a87418" stroke-width="2"/>`,
	};
	const bend = (mood - 5) * 2.6;
	const brow = cross || mood <= 2 ? `<path d="M-21-168l14 5M21-168l-14 5" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/>` : '';
	return `<g transform="scale(${size})"><ellipse cx="0" cy="2" rx="52" ry="10" fill="${INK}" opacity=".22"/>
${back}<path d="M-26-112c-20 16-24 60-24 108 14 9 86 9 100 0 0-48-4-92-24-108z" fill="${coat}"/>
<path d="M-26-112c-20 16-24 60-24 108 8 5 20 7 32 8-10-40-8-84 6-116z" fill="#fff" opacity=".13"/>
<path d="M-24-108c14 12 34 12 48 0" stroke="${CREAM}" stroke-width="7" fill="none" stroke-linecap="round"/>
<circle cx="0" cy="-66" r="4" fill="${CREAM}"/><circle cx="0" cy="-44" r="4" fill="${CREAM}"/><circle cx="0" cy="-22" r="4" fill="${CREAM}"/>
<circle cx="0" cy="-152" r="37" fill="${WOOD}"/><circle cx="-21" cy="-140" r="7" fill="#d98a6a" opacity=".55"/><circle cx="21" cy="-140" r="7" fill="#d98a6a" opacity=".55"/>
${k.beard ? `<path d="M-33-142c2 46 64 46 66 0-12 10-22 6-33 6s-21 4-33-6z" fill="${hair}"/>` : ''}
<circle cx="-13" cy="-154" r="4.5" fill="${INK}"/><circle cx="13" cy="-154" r="4.5" fill="${INK}"/>${brow}
<path d="M-12 ${f(-134 - bend / 3)}q12 ${f(bend)} 24 0" stroke="${k.beard ? CREAM : INK}" stroke-width="4" fill="none" stroke-linecap="round"/>
${front}${k.glasses ? `<g fill="none" stroke="${INK}" stroke-width="3"><circle cx="-14" cy="-154" r="11"/><circle cx="14" cy="-154" r="11"/><path d="M-3-154h6"/></g>` : ''}${hats[k.hat]}</g>`;
}

const heightOf = (p: Doll) => (p.age < 4 ? 100 : p.age < 13 ? 145 : p.age < 17 ? 190 : 222) + (['chef', 'top', 'crown', 'beanie'].includes(lookOf(p).hat) ? 22 : 0);

// ── buildings ───────────────────────────────────────────────────────────────

type Kind = 'house' | 'flat' | 'shop' | 'pub' | 'church' | 'hall' | 'caravan' | 'grand';
const WALLS = ['#c96f53', '#e3b873', '#8fae9b', '#d9c5a0', '#b9788a', '#7f9db5', '#cfa27e'];
const ROOFS = ['#6d4038', '#4c5563', '#7d5a45', '#3f5a5a'];

function kindOf(home: string): Kind {
	const h = home.toLowerCase();
	if (/caravan|van|boat|tent/.test(h)) return 'caravan';
	if (/church|chapel/.test(h) && !/(row|road|street|lane|hill)/.test(h)) return 'church';
	if (/pub|\binn\b|\barms\b|above the (crown|bell|swan)/.test(h)) return 'pub';
	if (/flat|above|shop|bakehouse|bakery/.test(h)) return 'shop';
	if (/vicarage|manor|hall|villa|house on/.test(h)) return 'grand';
	return 'house';
}

/** A building about 140 wide standing on (0, 0). */
function building(kind: Kind, seed: string, lit: boolean, sign = ''): string {
	const wall = pick(WALLS, `w${seed}`);
	const roof = pick(ROOFS, `r${seed}`);
	const tall = 110 + (hash(`t${seed}`) % 4) * 16;
	const pane = (x: number, y: number, i: number, w = 24, h = 30) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="${lit && (hash(seed) >> i) % 4 ? '#ffd873' : lit ? '#4b5468' : '#dcebef'}" stroke="${CREAM}" stroke-width="4"/><path d="M${x + w / 2} ${y}v${h}M${x} ${y + h / 2}h${w}" stroke="${CREAM}" stroke-width="2"/>`;
	const door = (x: number) => `<path d="M${x}0v-44q13-12 26 0v44z" fill="${pick(['#2f7476', '#8a3b2c', '#3b4a6b', '#4d6b46'], `d${seed}`)}"/><circle cx="${x + 20}" cy="-20" r="2.5" fill="${CREAM}"/>`;
	const board = (y: number, colour: string) => `<rect x="-62" y="${y}" width="124" height="24" fill="${colour}"/>${label(sign, 0, y + 18, 18, 116, CREAM)}`;
	const chimney = `<rect x="30" y="${-tall - 58}" width="18" height="40" fill="${roof}"/>`;
	switch (kind) {
		case 'caravan': return `<path d="M-68-14v-46q0-28 30-28h76q30 0 30 28v46z" fill="#f1e6cf"/><rect x="-68" y="-42" width="136" height="12" fill="${wall}"/>${pane(-50, -76, 1, 34, 26)}<rect x="16" y="-72" width="28" height="58" rx="3" fill="${wall}"/><circle cx="-22" cy="-10" r="14" fill="${INK}"/><circle cx="-22" cy="-10" r="6" fill="#999"/>`;
		case 'church': return `<rect x="-20" y="-100" width="92" height="100" fill="#b9ad98"/><path d="M-26-100l49-44 55 44z" fill="${roof}"/><rect x="-66" y="-170" width="50" height="170" fill="#c9bea9"/><path d="M-72-170l31-80 31 80z" fill="${roof}"/><path d="M-41-274v26M-49-264h16" stroke="${INK}" stroke-width="4"/><circle cx="-41" cy="-142" r="14" fill="${CREAM}" stroke="${INK}" stroke-width="2"/><path d="M-41-142v-9M-41-142h7" stroke="${INK}" stroke-width="2"/><path d="M-54 0v-40q13-20 26 0v40z" fill="#6d4038"/>${[2, 38].map((x) => `<path d="M${x}-28v-34q10-16 20 0v34z" fill="${lit ? '#ffd873' : '#8fb7c4'}"/>`).join('')}`;
		case 'hall': return `<rect x="-78" y="-112" width="156" height="112" fill="#dccdae"/><path d="M-88-112l88-52 88 52z" fill="#c4b18c"/><circle cx="0" cy="-130" r="14" fill="${CREAM}" stroke="${INK}" stroke-width="2"/><path d="M0-130v-9M0-130h7" stroke="${INK}" stroke-width="2"/>${[-66, -36, 22, 52].map((x) => `<rect x="${x}" y="-104" width="14" height="104" fill="${CREAM}"/>`).join('')}<rect x="-18" y="-58" width="36" height="58" fill="#6d4038"/>`;
		case 'pub': return `<rect x="-70" y="${-tall}" width="140" height="${tall}" fill="#f0e3c6"/><path d="M-70 ${-tall}v${tall}M70 ${-tall}v${tall}M-70-60h140M-30 ${-tall}v${tall - 60}M30 ${-tall}v${tall - 60}" stroke="#4a3428" stroke-width="8"/><path d="M-82 ${-tall}l20-46h124l20 46z" fill="${roof}"/>${pane(-60, -tall + 14, 1)}${pane(36, -tall + 14, 2)}${pane(-58, -40, 3, 34, 28)}${pane(24, -40, 4, 34, 28)}${door(-13)}${sign ? `<path d="M70-92h34" stroke="${INK}" stroke-width="5"/><rect x="78" y="-90" width="56" height="44" rx="3" fill="#8a3b2c"/>${label(sign, 106, -62, 17, 50, CREAM)}` : ''}`;
		case 'shop': return `<rect x="-66" y="${-tall - 24}" width="132" height="${tall + 24}" fill="${wall}"/><path d="M-74 ${-tall - 24}h148l-12-34h-124z" fill="${roof}"/>${pane(-46, -tall - 8, 1)}${pane(22, -tall - 8, 2)}${board(-90, roof)}<path d="M-66-66h132l8 20h-148z" fill="${CREAM}"/>${[-66, -30, 6, 42].map((x) => `<path d="M${x}-66h18l2 20h-21z" fill="${wall}"/>`).join('')}<rect x="-58" y="-42" width="70" height="34" fill="${lit ? '#ffd873' : '#dcebef'}" stroke="${CREAM}" stroke-width="4"/>${door(26)}`;
		case 'grand': return `<rect x="-76" y="${-tall - 10}" width="152" height="${tall + 10}" fill="${wall}"/><path d="M-86 ${-tall - 10}l86-54 86 54z" fill="${roof}"/>${[-62, -12, 38].map((x, i) => pane(x, -tall + 6, i + 1)).join('')}${pane(-62, -50, 5)}${pane(38, -50, 6)}${door(-13)}<path d="M-22-52h44" stroke="${CREAM}" stroke-width="7"/>`;
		default: return `${chimney}<rect x="-58" y="${-tall}" width="116" height="${tall}" fill="${wall}"/><path d="M-70 ${-tall}l70-62 70 62z" fill="${roof}"/>${pane(-44, -tall + 14, 1)}${pane(20, -tall + 14, 2)}${pane(-44, -46, 3)}${door(18)}`;
	}
}

/** One building per address, players' first. */
function homes(t: Town): { kind: Kind; seed: string; names: string[] }[] {
	const by = new Map<string, { kind: Kind; seed: string; names: string[] }>();
	for (const p of [...t.people].sort((a, b) => Number(b.player) - Number(a.player))) {
		const key = p.home.trim().toLowerCase() || p.id;
		const has = by.get(key);
		if (has) has.names.push(short(p.name));
		else by.set(key, { kind: kindOf(p.home), seed: key, names: [short(p.name)] });
	}
	return [...by.values()].slice(0, 14);
}

// ── things ──────────────────────────────────────────────────────────────────

const BIG: Prop[] = ['cart', 'van', 'stall', 'ladder', 'fire', 'bunting'];
const wheel = (x: number, r = 18) => `<circle cx="${x}" cy="${-r}" r="${r}" fill="${INK}"/><circle cx="${x}" cy="${-r}" r="${r / 2.4}" fill="#b9b3a8"/>`;
const THINGS: Record<Prop, string> = {
	bunting: '',
	cart: `<rect x="-66" y="-92" width="132" height="66" rx="4" fill="#2f7476"/><rect x="-74" y="-100" width="148" height="12" fill="${CREAM}"/><path d="M-60-100v-76M60-100v-76" stroke="${INK}" stroke-width="5"/><path d="M-78-172l14-28h128l14 28z" fill="#b8452f"/>${[-46, 0, 46].map((x) => `<path d="M${x - 11}-200h22l3 28h-28z" fill="${CREAM}"/>`).join('')}<rect x="-40" y="-124" width="34" height="24" fill="#8d8c8a"/><path d="M18-100v-14h18v14zM36-112q9 0 0 9" fill="${CREAM}" stroke="${INK}" stroke-width="2"/>${wheel(-40)}${wheel(40)}`,
	van: `<path d="M-100-18v-96q0-10 10-10h118l46 46q26 4 26 20v40z" fill="#efe6d3"/><path d="M-100-52h200v14h-200z" fill="#d97b34"/><path d="M34-112l34 36h-34z" fill="#9fc3cf"/>${wheel(-56, 22)}${wheel(58, 22)}`,
	stall: `<path d="M-74 0v-150M74 0v-150" stroke="#7b4f36" stroke-width="7"/><rect x="-84" y="-70" width="168" height="16" fill="#7b4f36"/><path d="M-92-140l18-40h148l18 40z" fill="${CREAM}"/>${[-74, -26, 22].map((x) => `<path d="M${x}-180h26l4 40h-30z" fill="#5f8a5b"/>`).join('')}${[-60, -34, -8, 18, 44].map((x, i) => `<circle cx="${x + 6}" cy="-82" r="12" fill="${['#b8452f', '#e2ab3b', '#5f8a5b'][i % 3]}"/>`).join('')}`,
	ladder: `<path d="M-22 0l12-230M22 0l-4-230" stroke="#a9773f" stroke-width="8"/>${[30, 70, 110, 150, 190].map((y) => `<path d="M-20-${y}h38" stroke="#a9773f" stroke-width="7"/>`).join('')}`,
	fire: `<path d="M-46 0l92-18M-46-18l92 18" stroke="#6d4038" stroke-width="12" stroke-linecap="round"/><path d="M0-128c12 34 46 48 40 88-4 26-76 26-80 0-4-28 22-30 18-58 12 6 18 18 18 28 8-14 10-36 4-58z" fill="#d97b34"/><path d="M2-72c6 18 22 26 18 44-4 16-36 16-40 0-2-18 18-22 22-44z" fill="#f4cf62"/>`,
	dog: `<path d="M-40 0v-34q0-14 16-14h40q4-22 26-20l10 12 14 2q0 16-20 16l-6 6V0h-11v-22h-46V0z" fill="#a9773f"/><path d="M-40-40q-18-6-14-24" stroke="#a9773f" stroke-width="8" fill="none" stroke-linecap="round"/><path d="M34-68q-12 6-6 24z" fill="#6d4038"/><circle cx="50" cy="-58" r="3" fill="${INK}"/>`,
	cat: `<path d="M-20 0q-6-44 16-50l-2-24 12 8h10l12-8v26q6 10-2 18V0z" fill="#4d4a55"/><path d="M-18-6q-26 0-20-34" stroke="#4d4a55" stroke-width="8" fill="none" stroke-linecap="round"/><circle cx="6" cy="-56" r="2.6" fill="#e2ab3b"/><circle cx="18" cy="-56" r="2.6" fill="#e2ab3b"/>`,
	goose: `<path d="M-44-34q30 30 62 4 6-8 4-52 2-16 16-14 8 2 8 10l14 4-14 6q-4 0-4 8 6 64-30 68-44 4-56-34z" fill="#fbf6ea"/><circle cx="38" cy="-88" r="2.6" fill="${INK}"/><path d="M46-88l16 5-16 5z" fill="#d97b34"/><path d="M-8-4V0M8-4V0" stroke="#d97b34" stroke-width="5"/>`,
	sheep: `<path d="M-22 0v-20M-6 0v-20M12 0v-20M26 0v-20" stroke="${INK}" stroke-width="7"/>${[-26, -8, 12, 28].map((x) => `<circle cx="${x}" cy="-36" r="19" fill="#fbf6ea"/><circle cx="${x * 0.8}" cy="-50" r="16" fill="#fbf6ea"/>`).join('')}<ellipse cx="46" cy="-46" rx="13" ry="16" fill="${INK}"/><circle cx="50" cy="-50" r="2.6" fill="#fff"/>`,
	bread: `<path d="M-46 0l6-30h80l6 30z" fill="#a9773f"/>${[-26, 0, 26].map((x) => `<ellipse cx="${x}" cy="-34" rx="19" ry="13" fill="#d79a4e"/><path d="M${x - 8}-38l6 8M${x + 2}-38l6 8" stroke="${CREAM}" stroke-width="3"/>`).join('')}`,
	cake: `<rect x="-38" y="-8" width="76" height="8" rx="4" fill="#d9d2c3"/><rect x="-30" y="-46" width="60" height="38" rx="3" fill="#e8b7bd"/><path d="M-30-40q10 14 20 0t20 0 20 0v-8h-60z" fill="#fff"/><path d="M0-48v-16" stroke="#3f6ea0" stroke-width="5"/><path d="M0-78q7 10 0 14-7-4 0-14z" fill="#e2ab3b"/>`,
	clipboard: `<g transform="rotate(-10)"><rect x="-24" y="-68" width="48" height="64" rx="4" fill="#7b4f36"/><rect x="-18" y="-58" width="36" height="48" fill="#fff"/><rect x="-10" y="-72" width="20" height="10" rx="3" fill="#8d8c8a"/><path d="M-12-46h24M-12-36h24M-12-26h14" stroke="${INK}" stroke-width="3"/></g>`,
	letter: `<g transform="rotate(8)"><rect x="-34" y="-50" width="68" height="46" rx="3" fill="#fffaf0" stroke="#c9bea9" stroke-width="2"/><path d="M-34-48l34 26 34-26" fill="none" stroke="#c9bea9" stroke-width="3"/><circle cx="0" cy="-22" r="8" fill="#b8452f"/></g>`,
	money: `<rect x="-38" y="-30" width="66" height="30" rx="3" fill="#7fa383"/><circle cx="-5" cy="-15" r="9" fill="${CREAM}"/>${[0, 8, 16].map((y) => `<ellipse cx="38" cy="${-6 - y}" rx="17" ry="7" fill="#e2ab3b" stroke="#a87418" stroke-width="2"/>`).join('')}`,
	phone: `<rect x="-19" y="-70" width="38" height="68" rx="7" fill="${INK}"/><rect x="-14" y="-62" width="28" height="48" fill="#9fd0d8"/><path d="M-9-54h18v12h-10l-5 6v-6h-3z" fill="#fff"/>`,
	flowers: `<path d="M-14 0l-5-34h38L14 0z" fill="#b8683f"/>${[[-16, -52, '#cf7d8d'], [2, -64, '#e2ab3b'], [19, -50, '#b8452f']].map(([x, y, c]) => `<path d="M${x} ${y}L0-32" stroke="#5f8a5b" stroke-width="4"/><circle cx="${x}" cy="${y}" r="11" fill="${c}"/><circle cx="${x}" cy="${y}" r="4" fill="${CREAM}"/>`).join('')}`,
	drink: `<path d="M-18 0l-4-50h40l-4 50z" fill="#d9942f"/><path d="M-24-50q2-14 12-10 8-10 18 0 12-4 14 10z" fill="#fff"/><path d="M17-40q18 0 13 24h-15" fill="none" stroke="#f0e3c6" stroke-width="6"/>`,
	box: `<rect x="-34" y="-48" width="68" height="48" fill="#c39a62"/><rect x="-6" y="-48" width="12" height="48" fill="#e3c899"/><path d="M-34-48l12-14h44l12 14z" fill="#d8b27b"/>`,
	trophy: `<path d="M-20-72h40q0 36-20 40-20-4-20-40z" fill="#e2ab3b"/><path d="M-20-66q-18 2-6 20M20-66q18 2 6 20" fill="none" stroke="#e2ab3b" stroke-width="5"/><path d="M0-34v18" stroke="#a87418" stroke-width="7"/><rect x="-18" y="-16" width="36" height="16" fill="${INK}"/>`,
};

// ── sky, ground, weather ────────────────────────────────────────────────────

const SKY: Record<string, [string, string]> = {
	morning: ['#8fc0cf', '#fbe3bd'], grey: ['#8b9ba5', '#d5d3c8'], evening: ['#2d3357', '#e0835a'], greyEvening: ['#2a3044', '#6d6a7a'],
};
function sky(id: string, when: Picture['when'], w: Weather): string {
	const dull = w === 'rain' || w === 'fog' || w === 'cloud' || w === 'snow';
	const [a, b] = SKY[when === 'evening' ? (dull ? 'greyEvening' : 'evening') : dull ? 'grey' : 'morning'];
	const cloud = (x: number, y: number, s: number) => g(x, y, s, `<path d="M-70 20q-30-4-22-28 8-20 32-14 10-34 46-28 24 4 28 24 34-8 40 18 2 24-26 28z" fill="#fff" opacity="${when === 'evening' ? 0.22 : 0.75}"/>`);
	const orb = when === 'evening'
		? `<circle cx="1010" cy="190" r="42" fill="#f8ebc4"/><circle cx="1028" cy="178" r="36" fill="${a}" opacity=".9"/>${[90, 240, 420, 640, 800, 930, 1130].map((x, i) => `<circle cx="${x}" cy="${150 + ((i * 53) % 110)}" r="3" fill="#fff" opacity=".8"/>`).join('')}`
		: `<circle cx="1010" cy="210" r="54" fill="#f6c453"/><circle cx="1010" cy="210" r="76" fill="#f6c453" opacity=".25"/>`;
	return `<defs><linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="${W}" height="${H}" fill="url(#${id}s)"/>${dull ? '' : orb}${dull || w === 'wind' ? cloud(180, 230, 1.2) + cloud(560, 225, 1.4) + cloud(960, 240, 1.25) : cloud(240, 200, 1) + cloud(690, 170, 0.8)}`;
}

function ground(place: Place, evening: boolean, snow: boolean): string {
	const grass = snow ? '#e9edf0' : evening ? '#4f6b55' : '#93b073';
	const hill = snow ? '#d5dde3' : evening ? '#3e5750' : '#a9bf86';
	const paving = place === 'green' || place === 'river' ? grass : snow ? '#dfe2e4' : place === 'carpark' ? (evening ? '#4c4c58' : '#8b8a8c') : evening ? '#7d6a62' : '#d8bf97';
	const marks = place === 'carpark'
		? [120, 360, 600, 840, 1080].map((x) => `<path d="M${x} 650L${600 + (x - 600) * 1.35} 900" stroke="#f0ead8" stroke-width="8" opacity=".7"/>`).join('')
		: place === 'green' ? [80, 210, 390, 560, 760, 930, 1090].map((x, i) => `<path d="M${x} ${690 + (i % 3) * 70}l-6-16M${x} ${690 + (i % 3) * 70}v-20M${x} ${690 + (i % 3) * 70}l6-16" stroke="#5f8a5b" stroke-width="4" stroke-linecap="round"/>`).join('')
		: place === 'river' ? `<path d="M0 672q150-26 300 0t300 0 300 0 300 0v78q-150 22-300 0t-300 0-300 0-300 0z" fill="${evening ? '#3f5a78' : '#7fb0c0'}"/><path d="M90 706h90M420 724h110M760 704h90M1010 726h80" stroke="#fff" opacity=".5" stroke-width="5" stroke-linecap="round"/>`
		: Array.from({ length: 34 }, (_, i) => `<rect x="${(i * 173) % 1180}" y="${650 + ((i * 67) % 240)}" width="44" height="13" rx="6" fill="${INK}" opacity=".07"/>`).join('');
	return `<path d="M0 420q220-120 470-40t730-50v300H0z" fill="${hill}"/><path d="M0 500q300-60 620-20t580-20v200H0z" fill="${grass}"/><rect y="622" width="${W}" height="${H - 622}" fill="${paving}"/>${marks}`;
}

function weather(w: Weather): string {
	const many = (n: number, one: (x: number, y: number, i: number) => string) => Array.from({ length: n }, (_, i) => one((i * 197) % W, 120 + ((i * 311) % (H - 140)), i)).join('');
	if (w === 'rain') return many(110, (x, y) => `<path d="M${x} ${y}l-8 26" stroke="#e4eef3" stroke-width="3" opacity=".6" stroke-linecap="round"/>`);
	if (w === 'snow') return many(120, (x, y, i) => `<circle cx="${x}" cy="${y}" r="${3 + (i % 4)}" fill="#fff" opacity=".9"/>`);
	if (w === 'fog') return `<rect y="112" width="${W}" height="${H - 112}" fill="#e6e9e6" opacity=".38"/>${[340, 430, 520, 610].map((y, i) => `<ellipse cx="${[260, 900, 420, 820][i]}" cy="${y}" rx="${520 + i * 40}" ry="30" fill="#f2f3ef" opacity=".4"/>`).join('')}`;
	if (w === 'wind') return [260, 340, 610].map((y, i) => `<path d="M${120 + i * 320} ${y}h180q30 0 26-22t-30-12" stroke="#fff" stroke-width="6" opacity=".7" fill="none" stroke-linecap="round"/>`).join('');
	return '';
}

// ── the scene ───────────────────────────────────────────────────────────────

const between = (ties: Tie[], a: string, b: string) => ties.find((t) => (t.a === a && t.b === b) || (t.a === b && t.b === a));

/** Stand people next to those they are closest to. */
function lineUp(ids: string[], ties: Tie[]): string[] {
	const left = [...ids];
	const row = left.splice(0, 1);
	while (left.length) {
		const score = (id: string, end: string) => between(ties, id, end)?.warmth ?? -0.5;
		let best = { i: 0, front: false, v: -99 };
		left.forEach((id, i) => {
			for (const front of [false, true]) {
				const v = score(id, front ? row[0] : row[row.length - 1]);
				if (v > best.v) best = { i, front, v };
			}
		});
		const [id] = left.splice(best.i, 1);
		if (best.front) row.unshift(id);
		else row.push(id);
	}
	return row;
}

const HEART = '<path d="M0 14C-30-8-18-28-6-24q6 2 6 8 0-6 6-8c12-4 24 16-6 38z" fill="#c8434a" stroke="#fff" stroke-width="3"/>';
const STORM = `<path d="M-22 8q-14-2-11-14 4-10 15-7 4-16 21-14 13 2 15 13 15-3 17 9 0 12-13 13z" fill="#5a5866" stroke="#fff" stroke-width="3"/><path d="M2 2l-10 18h9l-5 16 18-22h-10l7-12z" fill="#f4c542" stroke="#fff" stroke-width="1.5"/>`;

export function drawScene(t: Town, pic: Picture, id = 'a'): string {
	const evening = pic.when === 'evening';
	const cast = lineUp(pic.there.filter((x) => t.people.some((p) => p.id === x)), t.ties).map((x) => t.people.find((p) => p.id === x)!);
	const all = homes(t);
	const back = all.slice(7);
	const row = (list: typeof all, y: number, s: number, off: number) => list.map((h, i) => {
		const step = W / Math.max(list.length, 5);
		const x = W / 2 + (i - (list.length - 1) / 2) * step + off;
		return g(x, y, s, building(h.kind, h.seed, evening, h.names[0]) + (h.kind === 'shop' || h.kind === 'pub' ? '' : `<rect x="-52" y="4" width="104" height="26" rx="2" fill="${CREAM}"/>${label(h.names.slice(0, 2).join(' & '), 0, 23, 20, 96)}`));
	}).join('');
	const set: Partial<Record<Place, string>> = { pub: building('pub', 'thepub', evening, 'PUB'), church: building('church', 'thechurch', evening), hall: building('hall', 'thehall', evening), shop: building('shop', 'theshop', evening, 'SHOP') };
	const props = [...pic.props];
	if (pic.place === 'market' && !props.includes('stall')) props.unshift('stall');
	const big = props.filter((p) => BIG.includes(p) && p !== 'bunting').slice(0, 2);
	const small = props.filter((p) => !BIG.includes(p)).slice(0, 3);
	const gap = Math.min(230, 1060 / Math.max(1, cast.length));
	const scale = cast.length > 5 ? 1.05 : cast.length > 3 ? 1.2 : 1.35;
	const at = (i: number) => W / 2 + (i - (cast.length - 1) / 2) * gap;
	const FEET = 806;
	const bunting = props.includes('bunting') ? `<path d="M0 330Q300 420 600 340T1200 330" fill="none" stroke="${INK}" stroke-width="3"/>${Array.from({ length: 22 }, (_, i) => { const x = 20 + i * 54; const y = 333 + 44 * Math.abs(Math.sin((x / W) * Math.PI * 2)) * (x < 600 ? 1 : -0.2); return `<path d="M${x - 14} ${f(y)}h28l-14 30z" fill="${['#b8452f', '#e2ab3b', '#2f7476', CREAM][i % 4]}"/>`; }).join('')}` : '';
	const people = cast.map((p, i) => {
		const cross = cast.some((o) => (between(t.ties, p.id, o.id)?.warmth ?? 0) <= -2);
		const mark = pic.spot.includes(p.id) && !evening ? g(at(i) + 34 * scale, FEET - heightOf(p) * scale - 22, 1, `<path d="M-30-46h60q12 0 12 12v28q0 12-12 12h-38l-16 18 2-18h-8q-12 0-12-12v-28q0-12 12-12z" fill="#fff" stroke="${INK}" stroke-width="3"/>${label('?', 0, -7, 40, 60, '#b8452f')}`) : '';
		return g(at(i), FEET, scale, `<g class="doll">${doll(p, pic.faces[p.id] ?? p.mood, cross)}</g>`) + mark + `<rect x="${f(at(i) - Math.min(gap, 210) / 2 + 6)}" y="${FEET + 20}" width="${f(Math.min(gap, 210) - 12)}" height="46" rx="4" fill="${CREAM}"/>${label(short(p.name), at(i), FEET + 54, 34, Math.min(gap, 210) - 26)}`;
	}).join('');
	const signs = cast.slice(1).map((p, i) => {
		const tie = between(t.ties, cast[i].id, p.id);
		if (!tie) return '';
		const mid = (at(i) + at(i + 1)) / 2;
		if ((tie.kind === 'partner' || tie.kind === 'spouse') && tie.warmth >= 0) return g(mid, FEET - 200 * scale, 1.5, HEART);
		return tie.warmth <= -2 ? g(mid, FEET - 205 * scale, 1.3, STORM) : '';
	}).join('');
	const night = evening ? `<rect y="110" width="${W}" height="${H - 110}" fill="#232748" opacity=".16"/>` : '';
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(`${t.town}, day ${pic.n}, ${pic.when}: ${cast.map((p) => p.name).join(', ')}`)}">${sky(id, pic.when, pic.weather)}${ground(pic.place, evening, pic.weather === 'snow')}${row(back, 520, 0.72, 86)}${row(all.slice(0, 7), 612, 1.02, 0)}${set[pic.place] ? g(600, 660, 1.5, set[pic.place]!) : ''}${bunting}${big.map((p, i) => g(i ? 1070 : 124, 712, 1.1, THINGS[p])).join('')}${night}${pic.weather === 'fog' ? weather('fog') : ''}${people}${signs}${small.map((p, i) => g(small.length === 1 ? 1110 : [90, 1110, cast.length % 2 ? 600 - gap / 2 : 600][i], small.length === 3 && i === 2 ? 826 : 816, 1.15, THINGS[p])).join('')}${pic.weather === 'fog' ? '' : weather(pic.weather)}<rect width="${W}" height="112" fill="${INK}"/>${label(`${t.town.toUpperCase()}  ·  DAY ${pic.n}${evening ? ', EVENING' : ''}`, W / 2, 42, 26, 1100, '#e9b872')}${label(pic.title, W / 2, 92, 46, 1120, CREAM)}</svg>`;
}

// ── who is what to whom ─────────────────────────────────────────────────────

const THREAD: Record<string, { colour: string; name: string }> = {
	love: { colour: '#c8434a', name: 'Together' }, ex: { colour: '#b77a86', name: 'Used to be' }, family: { colour: '#d99a2b', name: 'Family' },
	friend: { colour: '#3d8578', name: 'Friends' }, rival: { colour: '#2c2933', name: 'Rivals' }, other: { colour: '#8793a6', name: 'Work, rent, next door' },
};
const threadOf = (t: Tie) => (t.kind === 'spouse' || t.kind === 'partner' ? 'love' : t.kind === 'ex' ? 'ex' : t.kind === 'sibling' || t.kind === 'parent' ? 'family' : t.kind === 'friend' ? 'friend' : t.kind === 'rival' ? 'rival' : 'other');

export function drawMap(t: Town): string {
	const players = t.people.filter((p) => p.player);
	const linked = new Set(t.ties.flatMap((x) => [x.a, x.b]));
	const others = t.people.filter((p) => !p.player && linked.has(p.id)).slice(0, 14 - Math.min(players.length, 12));
	// Round the table: each townsperson sits beside the player they are most tied to.
	const ring: Doll[] = [...players];
	for (const o of others) {
		const tie = t.ties.filter((x) => x.a === o.id || x.b === o.id).sort((a, b) => Math.abs(b.warmth) - Math.abs(a.warmth))[0];
		const i = ring.findIndex((p) => p.id === (tie.a === o.id ? tie.b : tie.a));
		ring.splice(i + 1, 0, o);
	}
	const [cx, cy, rx, ry] = [W / 2, 470, 460, 250];
	const s = ring.length > 9 ? 0.52 : 0.68;
	const pos = new Map(ring.map((p, i) => { const a = -Math.PI / 2 + (i / ring.length) * Math.PI * 2; return [p.id, [cx + rx * Math.cos(a), cy + ry * Math.sin(a)] as const]; }));
	const used = new Set<string>();
	const lines = t.ties.filter((x) => pos.has(x.a) && pos.has(x.b)).map((x) => {
		const [[x1, y1], [x2, y2]] = [pos.get(x.a)!, pos.get(x.b)!];
		const k = threadOf(x);
		used.add(k);
		const [mx, my] = [(x1 + x2) / 2 + (cx - (x1 + x2) / 2) * 0.35, (y1 + y2) / 2 + (cy - (y1 + y2) / 2) * 0.35];
		const mark = k === 'love' ? HEART : x.warmth <= -2 ? STORM : '';
		return `<path d="M${f(x1)} ${f(y1)}Q${f(mx)} ${f(my)} ${f(x2)} ${f(y2)}" fill="none" stroke="${THREAD[k].colour}" stroke-width="${4 + Math.abs(x.warmth) * 1.6}" stroke-linecap="round"${x.warmth < 0 ? ' stroke-dasharray="4 16"' : ''}/>${mark ? g((x1 + 2 * mx + x2) / 4, (y1 + 2 * my + y2) / 4, 1, mark) : ''}`;
	}).join('');
	const dolls = ring.map((p) => { const [x, y] = pos.get(p.id)!; return g(x, y + 60, s, doll(p)) + `<rect x="${f(x - 74)}" y="${f(y + 66)}" width="148" height="36" rx="4" fill="${p.player ? INK : '#fff'}"/>${label(short(p.name), x, y + 92, 27, 136, p.player ? CREAM : INK)}`; }).join('');
	const keys = Object.entries(THREAD).filter(([k]) => used.has(k));
	const wide = keys.map(([, v]) => 74 + v.name.length * 13);
	let kx = (W - wide.reduce((a, b) => a + b, 0)) / 2;
	const legend = keys.map(([, v], i) => { const x = kx; kx += wide[i]; return `<path d="M${f(x)} 852h36" stroke="${v.colour}" stroke-width="9" stroke-linecap="round"/><text x="${f(x + 48)}" y="861" ${FONT} font-size="24" fill="${INK}">${v.name}</text>`; }).join('');
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(`Who is what to whom in ${t.town}`)}"><rect width="${W}" height="${H}" fill="#f3e6cb"/><ellipse cx="${cx}" cy="${cy + 30}" rx="${rx - 40}" ry="${ry - 30}" fill="#ead8b4"/>${lines}${dolls}<rect width="${W}" height="84" fill="${INK}"/>${label(`${t.town}: who's who`, W / 2, 57, 42, 1100, CREAM)}${legend}<text x="${W / 2}" y="890" ${FONT} font-size="20" fill="${INK}" text-anchor="middle">Thick thread: strong feelings. Dotted: not getting on.</text></svg>`;
}
