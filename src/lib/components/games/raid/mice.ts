// The eight mice of Biscuit Raid by seat: the colour of the nightcap and
// nightshirt, the same on the TV and on that player's phone. Bright enough
// for dark ink on top and for the larder's night behind.
export const MOUSE_COLOURS = ['#f0693c', '#58b7e8', '#f3cf45', '#7cc46a', '#c98bea', '#f58fae', '#46c7b4', '#e8e2d2'] as const;

export const mouseColour = (seat: number): string => MOUSE_COLOURS[((seat % 8) + 8) % 8];

/** `calm` on the shelf, `scared` when something turns up, `dizzy` once caught, `asleep` at home. */
export type Mood = 'calm' | 'scared' | 'dizzy' | 'asleep';

export const crumbs = (k: number): string => `${k} ${k === 1 ? 'crumb' : 'crumbs'}`;
