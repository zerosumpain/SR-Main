import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ADMIN_ROUTE_REDIRECTS, ADMIN_SECTIONS, activeSection, adminPages, findPages, placeOf, reachableSections, resolveAdminRedirect } from './admin-nav';

/** `/admin/access/[person]` for every admin page there is. */
const routes = readdirSync('src/routes/admin', { recursive: true, encoding: 'utf8' })
  .filter((f) => /(^|\/)\+page\.svelte$/.test(f))
  .map((f) => `/admin/${f}`.replace(/\/\+page\.svelte$/, ''));
const fixed = routes.filter((r) => !r.includes('['));
const items = ADMIN_SECTIONS.flatMap((s) => s.items);
const pages = adminPages();
const pageFile = (href: string) => readFileSync(`src/routes${href}/+page.svelte`, 'utf8');

describe('the admin menu', () => {
  it('is eight sections, design second', () => {
    expect(ADMIN_SECTIONS.map((s) => s.label)).toEqual(['Overview', 'Design', 'Content', 'Connections', 'Engines', 'Usage', 'Estate', 'People']);
    expect(ADMIN_SECTIONS[1].href).toBe('/admin/estate/design-system/studio');
  });

  // Quiz packs, TVs and WhatsApp were once real pages that no menu named.
  it('lists every admin page that has an address of its own', () => {
    expect(fixed.length).toBeGreaterThan(20);
    expect(fixed.filter((r) => r !== '/admin' && !items.some((i) => i.href === r))).toEqual([]);
  });

  it('files every page below a listed one', () => {
    for (const r of routes) expect(placeOf(r.replace('[person]', 'u_1')), r).not.toBeNull();
  });

  it('names only pages that exist', () => {
    // Served by SR-Jkai-Core, SR-Workflows and SR-Drive.
    const otherApps = ['/jkai', '/jkai/factory', '/jkai/canvas', '/drive'];
    for (const p of pages) {
      if (otherApps.includes(p.href)) continue;
      expect(existsSync(`src/routes${p.href}/+page.svelte`), p.href).toBe(true);
    }
  });

  it('names each page once, and says what it is for', () => {
    expect(new Set(pages.map((p) => p.href)).size).toBe(pages.length);
    for (const p of pages) expect(p.blurb, p.href).toMatch(/^\S.*[.]$/);
  });

  it('calls a page the same thing on its tab, its heading and its browser title', () => {
    for (const i of items) {
      const src = pageFile(i.href);
      expect(src, i.href).toContain(`<title>${i.label} — Admin</title>`);
      // The studio gives its height to the preview: its heading is in its toolbar.
      if (i.label === 'Studio') {
        expect(src).toContain('<h1>Studio</h1>');
        continue;
      }
      expect(src, i.href).toMatch(new RegExp(`<PageHeader[^>]*?title="${i.label}"`, 's'));
      expect(src, i.href).not.toMatch(/<PageHeader[^>]*?kicker=/s);
    }
  });
});

describe('which tab lights', () => {
  it('is the page itself, for every page in the menu', () => {
    for (const s of ADMIN_SECTIONS) {
      for (const i of s.items) expect(placeOf(i.href), i.href).toEqual({ section: s, item: i });
    }
  });

  it('is the owner of a deeper page', () => {
    expect(placeOf('/admin/access/u_123')?.item?.label).toBe('People');
    expect(placeOf('/admin/content/blog/12/')?.item?.label).toBe('Posts');
    expect(placeOf('/admin/ai/datastore/notes')?.item?.label).toBe('Datastore');
  });

  it('files a page by its section, not its address', () => {
    expect(activeSection('/admin/access/security')?.label).toBe('Estate');
    expect(activeSection('/admin/ops/costs')?.label).toBe('Usage');
    expect(activeSection('/admin/estate/design-system')?.label).toBe('Design');
    expect(activeSection('/admin')?.label).toBe('Overview');
    expect(activeSection('/admin/accessory')).toBeUndefined();
  });
});

describe('what a showcase visitor is offered', () => {
  const reach = ['/admin', '/admin/content/voice', '/admin/ai/models', '/releases'];

  it('is only what their grants open, outside admin as well', () => {
    const got = reachableSections(reach);
    expect(got.map((s) => s.label)).toEqual(['Overview', 'Content', 'Engines']);
    expect(adminPages(got).map((p) => p.href).sort()).toEqual(['/admin/ai/models', '/admin/content/voice']);
    expect(got[1].href).toBe('/admin/content/voice');
  });

  it('is nothing when they hold nothing', () => {
    expect(reachableSections([])).toEqual([]);
  });
});

describe('finding a page', () => {
  const found = (q: string) => adminPages(findPages(ADMIN_SECTIONS, q)).map((p) => p.label);

  it('takes the old names as well as the new ones', () => {
    expect(found('costs')).toEqual(['Spend']);
    expect(found('hero')).toEqual(['Front page']);
    expect(found('eleven')).toEqual(['Keys']);
    expect(found('gmail')).toEqual(['Status']);
    expect(found('whoop')).toEqual(['Status']);
    expect(found('usage web')).toEqual(['Web search']);
    expect(found('approvals')).toEqual(['Tools']);
    expect(found('advisories')).toEqual(['Security']);
    expect(found('run log')).toEqual(['Spend']);
    expect(found('tv')).toContain('Devices');
    expect(found('routing')).toEqual(['Models']);
    expect(found('zzz')).toEqual([]);
  });
});

describe('folded control pages', () => {
  it('sends the old improvement and doctor admin pages to their /jkai/develop ledgers', () => {
    expect(resolveAdminRedirect('/admin/ai/improvement')).toBe('/jkai/develop/improvement');
    expect(resolveAdminRedirect('/admin/ai/doctor')).toBe('/jkai/develop/doctor');
  });

  it('never redirects a page the menu names', () => {
    for (const i of items) expect(resolveAdminRedirect(i.href), i.href).toBeNull();
  });
});

describe('Connections, folded to three pages', () => {
  it('sends every address that went to the page that took its work', () => {
    for (const old of ['/admin/ai/keys', '/admin/ai/apis', '/admin/keys', '/admin/integrations', '/admin/deepdive']) {
      expect(resolveAdminRedirect(old), old).toBe('/admin/connections/credentials');
    }
    for (const old of ['/admin/connections/gmail', '/admin/connections/health', '/admin/gmail', '/admin/health']) {
      expect(resolveAdminRedirect(old), old).toBe('/admin/connections');
    }
    expect(resolveAdminRedirect('/admin/connections/catalog')).toBe('/admin/connections');
  });

  it('leaves alone the endpoints below Keys, which the canvas calls', () => {
    expect(resolveAdminRedirect('/admin/connections/credentials/c_1/status')).toBeNull();
  });

  it('sends nobody on twice', () => {
    for (const [old, to] of Object.entries(ADMIN_ROUTE_REDIRECTS)) expect(resolveAdminRedirect(to), old).toBeNull();
  });
});

describe('Engines, folded to four pages and the mail review', () => {
  it('opens the tab that took each page', () => {
    expect(ADMIN_SECTIONS.find((s) => s.label === 'Engines')?.items.map((i) => i.label)).toEqual(['Running now', 'Models', 'Tools', 'Mail review', 'Datastore']);
    expect(resolveAdminRedirect('/admin/ops/tool-usage')).toBe('/admin/ai/tools?tab=calls');
    expect(resolveAdminRedirect('/admin/ai/approvals')).toBe('/admin/ai/tools?tab=approvals');
    expect(resolveAdminRedirect('/admin/jkai-approvals')).toBe('/admin/ai/tools?tab=approvals');
    expect(resolveAdminRedirect('/admin/ai/model-routing')).toBe('/admin/ai/models?tab=routing');
    expect(resolveAdminRedirect('/admin/ai/approvals/')).toBe('/admin/ai/tools?tab=approvals');
  });
});

describe('a page that became a tab', () => {
  it('names a tab its page really has', () => {
    for (const i of items) {
      for (const t of i.tabs ?? []) {
        const [path, query] = t.href.split('?');
        expect(path).toBe(i.href);
        expect(pageFile(i.href), t.href).toContain(`?${query}`);
      }
    }
  });
});

describe('Usage, Estate and People, each a tab shorter', () => {
  it('opens the tab that took each page', () => {
    expect(resolveAdminRedirect('/admin/ops/actions')).toBe('/admin/ops/costs?tab=runs');
    expect(resolveAdminRedirect('/admin/agent/actions')).toBe('/admin/ops/costs?tab=runs');
    expect(resolveAdminRedirect('/admin/ops/advisories')).toBe('/admin/access/security?tab=advisories');
    expect(resolveAdminRedirect('/admin/access/tvs')).toBe('/admin/access/app?tab=tvs');
  });

  it('is 22 tabs in all, down from 32', () => {
    expect(items.length).toBe(22);
  });
});

describe('WhatsApp, moved out of admin', () => {
  it('sends the old addresses to /whatsapp', () => {
    expect(resolveAdminRedirect('/admin/connections/whatsapp/contacts')).toBe('/whatsapp');
    expect(resolveAdminRedirect('/admin/connections/whatsapp')).toBe('/whatsapp/connection');
  });
});
