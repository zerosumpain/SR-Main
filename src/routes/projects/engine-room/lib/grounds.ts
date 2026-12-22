// grounds.ts — the colour each part stands on, in the front page's palette
// (components/now/Posters.svelte). A part keeps its colour everywhere: its poster on the
// overview, its hub and the head of its chapters. Its tab in the bar wears the same colour
// as a mark (--er-daydream and so on, in +layout.svelte).
import type { Ground } from '$lib/now/palette';
import type { PartId } from './nav';

export const PART_GROUND = { daydream: 'petrol', build: 'orange', app: 'olive' } as const satisfies Record<PartId, Ground>;
