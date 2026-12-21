/**
 * Other Lives: a life simulator played in one WhatsApp group. The shapes of a
 * season. Everything true about the town is HERE, written only by code
 * (./world); the model writes prose and proposes changes, which ./world checks.
 */
import type { Look, Picture } from './picture';

export type Romance = 'any' | 'npc' | 'none';
export type Phase = 'lobby' | 'casting' | 'cast' | 'running' | 'finished';

export const TIE_KINDS = ['sibling', 'parent', 'spouse', 'partner', 'ex', 'friend', 'rival', 'colleague', 'landlord', 'neighbour'] as const;
/** `parent` and `landlord` are directed: `a` is the parent or landlord of `b`. */
export type TieKind = (typeof TIE_KINDS)[number];

export const TENDENCIES = ['risk', 'loyalty', 'generosity', 'chaos'] as const;
export type Tendency = (typeof TENDENCIES)[number];

export interface Player {
	/** Also the id of the character they play. */
	id: string;
	number: string;
	name: string;
	/** Who their character may fall for. 'none' until they say otherwise. */
	romance: Romance;
	answers: { q: string; a: string }[];
	left?: boolean;
}

export interface Person {
	id: string;
	player: boolean;
	name: string;
	age: number;
	job: string;
	home: string;
	trait: string;
	want: string;
	/** Known to the storyteller, not to the group, until the story lets it out. */
	secret: string;
	/** 0 (skint) to 10 (loaded). */
	money: number;
	/** 0 (rock bottom) to 10 (flying). */
	mood: number;
	/** -5 to 5 each: what this person actually does, learned from play. */
	tend: Record<Tendency, number>;
	active: boolean;
}

export interface Tie {
	a: string;
	b: string;
	kind: TieKind;
	/** -5 (not speaking) to 5 (inseparable). */
	warmth: number;
}

export interface Dilemma {
	id: string;
	kind: 'personal' | 'vote';
	/** Player ids it is put to (everyone, for a vote). */
	for: string[];
	text: string;
	options: string[];
	answers: Record<string, string>;
	waId?: string;
	secret?: string;
}

export interface Day {
	n: number;
	/** London date it opened, YYYY-MM-DD. */
	date: string;
	title: string;
	scene: string;
	dilemmas: Dilemma[];
	meddling: { by: string; text: string }[];
	status: 'open' | 'done';
}

export interface CastingQuestion {
	kind: 'open' | 'romance' | 'peer';
	text: string;
	options: string[];
	/** Player id → answer. */
	answers: Record<string, string>;
	waId?: string;
	secret?: string;
}

export type OutRef = { on: 'dilemma'; id: string } | { on: 'question'; index: number };

/** A message written but not yet sent. Saved first, so a failed send is retried and never rewritten. */
export interface Outgoing {
	text: string;
	/** Set = a poll, with `text` as its question. */
	options?: string[];
	ref?: OutRef;
	/** Sent as a picture with `text` as its caption; as plain text if it cannot be drawn. */
	picture?: Picture | 'map';
}

export interface LifeState {
	v: 1;
	season: number;
	phase: Phase;
	/** The invitation to join has been posted. */
	invited: boolean;
	town: string;
	players: Player[];
	people: Person[];
	ties: Tie[];
	casting: { questions: CastingQuestion[]; index: number; askedAt: string } | null;
	/** London date the cast was announced: play starts the day after. */
	castDate: string | null;
	day: Day | null;
	/** One line per thing that happened, oldest first. */
	chronicle: { n: number; line: string }[];
	/** Loose ends for the storyteller to pick up. */
	threads: string[];
	/** Subjects a player has ruled out. */
	lines: string[];
	/** Pairs that must stay no closer than friends: "p1|p2", sorted. */
	vetoes: string[];
	/** Day number each player was last put on the spot. */
	featured: Record<string, number>;
	outbox: Outgoing[];
	/** Days in a row nobody answered. */
	silentDays: number;
	asleep: boolean;
	fails: number;
	retryAt: string | null;
	/** How players asked to be painted, by person id. */
	looks?: Record<string, Look>;
	/** Every picture of the season, oldest first. */
	album?: Picture[];
}

export const SEASON_DAYS = 42;
/** A year passes in the town every this many days. */
export const YEAR_DAYS = 7;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 12;
export const MAX_PEOPLE = 26;

export function newState(season = 1, lines: string[] = []): LifeState {
	return {
		v: 1, season, phase: 'lobby', invited: false, town: '', players: [], people: [], ties: [], casting: null, castDate: null, day: null,
		chronicle: [], threads: [], lines, vetoes: [], featured: {}, outbox: [], silentDays: 0, asleep: false, fails: 0, retryAt: null,
	};
}

/** The group's switch and clock, set on /whatsapp/lives. */
export interface LifeSettings {
	jid: string;
	enabled: boolean;
	paused: boolean;
	/** London hours: when the day opens and when it is settled. */
	openHour: number;
	settleHour: number;
	/** A one-off asked for on the panel, done on the engine's next pass. */
	command: string | null;
}
