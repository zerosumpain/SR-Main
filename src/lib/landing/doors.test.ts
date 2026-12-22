import { describe, expect, it } from 'vitest';
import { OWNER_DAYDREAMS, restDoors } from './doors';
import { codaItems } from './showcase-notes';
import { codaSegments, plainText } from './showcase-sentence';
import { signposts } from './showcase-place-words';

const hrefs = (owner?: boolean) => [
  codaItems(owner).map((c) => c.door.href),
  signposts(owner).map((a) => a.href),
  codaSegments(owner).flatMap((s) => (s.t === 'word' && s.href ? [s.href] : [])),
];

describe('what runs while I’m not looking', () => {
  it('opens the thing itself for the owner, as a full page load where another app serves it', () => {
    for (const h of hrefs(true)) expect(h).toEqual(['/jkai/canvas', '/jkai', '/projects/engine-room/app']);
    expect(restDoors(true).workflows.reload && restDoors(true).jkai.reload).toBe(true);
    expect(OWNER_DAYDREAMS.href).toBe('/jkai/daydreams');
  });

  it('never sends a visitor to a page that only offers them a sign-in', () => {
    for (const owner of [false, undefined]) for (const h of hrefs(owner)) expect(h.every((x) => x.startsWith('/projects/'))).toBe(true);
  });

  it('carries words only: no count, no time, nothing about this minute', () => {
    const said = [...codaItems(true).map((c) => c.line), ...signposts(true).map((a) => a.status), plainText(codaSegments(true))].join(' ');
    expect(said).not.toMatch(/\d|\bago\b|just now|right now|busy|quiet|running/i);
  });
});
