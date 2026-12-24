import { describe, expect, it } from 'vitest';
import { navCellsFor, subnavFor, visibleItems, JKAI_ITEM, SITE_ITEMS } from './site-nav';

describe('a member is offered exactly what they can reach', () => {
  it('shows an owner-only site cell they reach, and links a cell to the first page under it', () => {
    const cells = navCellsFor('/', false, ['/jkai/notes', '/research']);
    const byLabel = Object.fromEntries(cells.map((c) => [c.label, c.href]));
    expect(byLabel.Research).toBe('/research');
    // jkai is its own menu cell on every bar, outside the strip.
    expect(byLabel.jkai).toBeUndefined();
    expect(visibleItems([JKAI_ITEM], false, ['/jkai/notes', '/research'])[0]?.href).toBe('/jkai/notes');
    expect(byLabel.News).toBeUndefined();
    expect(byLabel.Drive).toBeUndefined();
  });

  it('a Family Circle member reaches the House through People', () => {
    const byLabel = Object.fromEntries(visibleItems(SITE_ITEMS, false, ['/home/people']).map((c) => [c.label, c.href]));
    expect(byLabel.House).toBe('/home/people');
  });

  it('inside an owner-only section, only the reachable cells', () => {
    expect(subnavFor('/home/people', false, ['/home/people']).map((i) => i.href)).toEqual(['/home/people']);
    expect(subnavFor('/home/people', false, [])).toEqual([]);
  });

  it('links a section cell to the one page inside it they reach, never the root cell', () => {
    const reach = ['/jkai/codegraph', '/jkai/develop', '/jkai/builds', '/jkai/daydreams/impact'];
    const cells = subnavFor('/jkai/builds', false, reach);
    expect(cells.map((i) => [i.label, i.href])).toEqual([
      ['Codegraph', '/jkai/codegraph'],
      ['Builds', '/jkai/builds'],
      ['Daydreams', '/jkai/daydreams/impact'],
    ]);
    expect(subnavFor('/jkai/daydreams/impact', false, reach).map((i) => i.href)).toEqual(['/jkai/daydreams/impact']);
  });

  it('opens Shipped at the work in hand for the owner, and at the log for a member', () => {
    const at = (cells: typeof SITE_ITEMS) => cells.find((c) => c.label === 'Shipped')?.href;
    expect(at(visibleItems(SITE_ITEMS, true))).toBe('/releases/work');
    expect(at(visibleItems(SITE_ITEMS, false, ['/releases', '/jkai/builds']))).toBe('/releases');
    expect(at(visibleItems(SITE_ITEMS, false, ['/jkai/builds']))).toBeUndefined();
  });

  it('changes nothing for the owner or a signed-out visitor', () => {
    expect(navCellsFor('/', true)).toEqual(navCellsFor('/', true, ['/research']));
    expect(navCellsFor('/', false).some((c) => c.ownerOnly)).toBe(false);
  });
});
