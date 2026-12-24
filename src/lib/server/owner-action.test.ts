import { describe, expect, it, vi } from 'vitest';

const env = vi.hoisted(() => ({ AUTH_ALLOWED_EMAILS: 'owner@example.com, second@example.com' as string | undefined }));
vi.mock('$env/dynamic/private', () => ({ env }));
vi.mock('$lib/db', () => ({ db: {} }));

import { AREAS, requiredFor } from '$lib/access/catalogue';
import { requireOwnerAction } from './owner-action';

const SITE = 'https://site.test';
const GOOD = { origin: SITE, 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' };
const ask = (email: string | null, headers: Record<string, string> = GOOD) =>
  requireOwnerAction({
    locals: { auth: async () => (email ? { user: { email }, expires: '' } : null) },
    request: new Request(`${SITE}/api/pull-requests`, { method: 'POST', headers, body: '{}' }),
    url: new URL(`${SITE}/api/pull-requests`),
  } as never);

describe('actions that are his alone', () => {
  it('lets him through from the site', async () => {
    await expect(ask('Owner@Example.com')).resolves.toBe('owner@example.com');
  });
  it.each([
    ['nobody signed in', null, 401],
    ['a member', 'member@example.com', 403],
    ['a second address on the owner list', 'second@example.com', 403],
    ['a lookalike', 'owner@example.com.evil.test', 403],
  ])('refuses %s', async (_who, email, status) => {
    await expect(ask(email)).rejects.toMatchObject({ status });
  });
  it.each([
    ['another site', { ...GOOD, origin: 'https://evil.test', 'sec-fetch-site': 'cross-site' }, 403],
    ['a subdomain', { ...GOOD, origin: 'https://app.site.test', 'sec-fetch-site': 'same-site' }, 403],
    ['a sandboxed page', { ...GOOD, origin: 'null' }, 403],
    ['no origin at all', { 'content-type': 'application/json' }, 403],
    ['a body with no declared type', { origin: SITE }, 415],
  ])('refuses his own session used from %s', async (_from, headers, status) => {
    await expect(ask('owner@example.com', headers as Record<string, string>)).rejects.toMatchObject({ status });
  });
  it('refuses everybody when no owner is configured', async () => {
    const was = env.AUTH_ALLOWED_EMAILS;
    env.AUTH_ALLOWED_EMAILS = undefined;
    await expect(ask('owner@example.com')).rejects.toMatchObject({ status: 401 });
    env.AUTH_ALLOWED_EMAILS = was;
  });
  it('is behind no permission that can be handed out', () => {
    expect(AREAS.length).toBeGreaterThan(0);
    for (const id of ['/api/pull-requests', '/api/pull-requests/answer', '/releases/pulls'])
      for (const verb of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']) expect(requiredFor(id, verb), `${verb} ${id}`).toBeNull();
  });
  it('every endpoint under /api/pull-requests asks it', () => {
    const files = import.meta.glob('/src/routes/api/pull-requests/**/+server.ts', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
    expect(Object.keys(files).length).toBeGreaterThan(1);
    for (const [f, src] of Object.entries(files)) expect(src, f).toContain('await requireOwnerAction(event)');
  });
});
