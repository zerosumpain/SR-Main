import { describe, expect, it, vi } from 'vitest';

vi.mock('$lib/db', () => ({ db: {} }));
vi.mock('./members', () => ({ disableMemberGmail: vi.fn(), ensureMemberPrincipal: vi.fn() }));

const { effectivePermissions, groupIdFromLabel } = await import('./grants');

const groups = new Map<string, readonly unknown[]>([
  ['family-circle', ['family:circle']],
  ['readers', ['research:all', 'news:self', 'not-a-permission']],
]);

describe('effectivePermissions', () => {
  it('is the union of the groups and the one-off grants', () => {
    const got = effectivePermissions(
      { role: 'guest', groups: ['family-circle', 'readers'], grants: ['jkai.intel:self'] },
      groups,
    );
    expect([...got].sort()).toEqual(['family:circle', 'jkai.intel:self', 'news:self', 'research:all']);
  });

  it('ignores a group that no longer exists and permissions no code defines', () => {
    const got = effectivePermissions({ role: 'guest', groups: ['gone', 7], grants: ['owner', 'jkai.canvas:self'] }, groups);
    expect(got.size).toBe(0);
  });

  it('reads a pre-groups member row as their own intel space', () => {
    expect([...effectivePermissions({ role: 'member', groups: [], grants: [] }, groups)]).toEqual(['jkai.intel:self']);
  });

  it('holds only grants of open areas — the retired one is stored but never held', async () => {
    // effectivePermissions drops a grant whose area is closed (isOpenPermission):
    // a tick at /admin/access for a closed area is stored but never held, so it
    // cannot open anything before the area's scoping ships.
    const { AREAS } = await import('$lib/access/catalogue');
    // Name each closed area here and assert its grants are dropped.
    expect(AREAS.filter((a) => !a.open).map((a) => a.id)).toEqual(['jkai.codegraph']);
    const got = effectivePermissions(
      { role: 'guest', groups: [], grants: ['drive:admin', 'research:self', 'health:all', 'workflows:self', 'admin:self', 'jkai.codegraph:self'] },
      groups,
    );
    expect([...got].sort()).toEqual(['admin:self', 'drive:admin', 'health:all', 'research:self', 'workflows:self']);
  });

  it('gives a guest with nothing nothing', () => {
    expect(effectivePermissions({ role: 'guest', groups: null, grants: null }, groups).size).toBe(0);
  });
});

describe('groupIdFromLabel', () => {
  it('slugs a label', () => {
    expect(groupIdFromLabel('  Research readers! ')).toBe('research-readers');
    expect(groupIdFromLabel('Kids & Teens')).toBe('kids-teens');
    expect(groupIdFromLabel('!!!')).toBe('');
  });
});
