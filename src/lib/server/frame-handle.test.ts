import { describe, expect, it, vi } from 'vitest';

const OWNER = 'owner@example.test';
vi.mock('$env/dynamic/private', () => ({ env: { AUTH_ALLOWED_EMAILS: OWNER } }));

const { frameDecisionFor, studioFrameHandle } = await import('./frame-handle');
const { issueFrameTicket } = await import('./frame-ticket');

const SECRET = 'auth-secret';

/**
 * A request as SvelteKit and Auth.js present it in production: `locals.auth()`
 * re-sets the session cookie, and SvelteKit throws once the response has been
 * generated. This is what #1375 met in production (and not on the dev server,
 * whose private-address bypass answered "owner" when the session check threw).
 */
function request(path: string, email: string | null, headers: Record<string, string> = { 'sec-fetch-dest': 'iframe', 'sec-fetch-site': 'same-origin' }) {
  let generated = false;
  const calls = { before: 0, after: 0 };
  const event = {
    url: new URL(`https://strangeramblings.com${path}`),
    request: new Request(`https://strangeramblings.com${path}`, { headers }),
    getClientAddress: () => '203.0.113.9',
    locals: {
      auth: async () => {
        if (generated) {
          calls.after++;
          throw new Error('Cannot use `cookies.set(...)` after the response has been generated');
        }
        calls.before++;
        return email ? { user: { email }, expires: '' } : null;
      },
    } as unknown as App.Locals,
  };
  const resolve = async () => {
    generated = true;
    return new Response('ok');
  };
  return { event, resolve, calls };
}

async function run(path: string, email: string | null, headers?: Record<string, string>) {
  const r = request(path, email, headers);
  const log: string[] = [];
  await studioFrameHandle(() => SECRET)({ event: r.event as never, resolve: r.resolve as never });
  const decision = frameDecisionFor(r.event as never, (l) => log.push(l));
  return { decision, log, calls: r.calls };
}

describe('the studio frame check, as production runs it', () => {
  const ticket = () => encodeURIComponent(issueFrameTicket(SECRET));

  it('opens an admin page to the owner with a valid ticket, asking the session before the response exists', async () => {
    const { decision, log, calls } = await run(`/admin?sr_frame=${ticket()}`, OWNER);
    expect(decision.xFrameOptions).toBe('SAMEORIGIN');
    expect(decision.noReferrer).toBe(true);
    expect(calls).toEqual({ before: 1, after: 0 });
    expect(log).toEqual([]);
  });

  it('refuses, and says why, for each missing condition', async () => {
    const cases: [string, string | null, Record<string, string> | undefined, RegExp][] = [
      [`/admin/estate?sr_frame=junk`, OWNER, undefined, /ticket invalid or expired/],
      [`/admin/estate?sr_frame=${ticket()}`, null, undefined, /not the owner/],
      [`/admin/estate?sr_frame=${ticket()}`, 'someone@example.test', undefined, /not the owner/],
      [`/admin/estate?sr_frame=${ticket()}`, OWNER, { 'sec-fetch-dest': 'document', 'sec-fetch-site': 'same-origin' }, /Sec-Fetch-Dest is document/],
      [`/admin/estate?sr_frame=${ticket()}`, OWNER, { 'sec-fetch-dest': 'iframe', 'sec-fetch-site': 'cross-site' }, /Sec-Fetch-Site is cross-site/],
      [`/admin/estate/design-system/studio?sr_frame=${ticket()}`, OWNER, undefined, /studio never opens/],
    ];
    for (const [path, email, headers, why] of cases) {
      const { decision, log } = await run(path, email, headers);
      expect(decision, path).toEqual({ xFrameOptions: 'DENY', frameAncestors: "'none'", noReferrer: false });
      expect(log.join('\n'), path).toMatch(why);
      // The log names the page, never the ticket.
      expect(log.join('\n')).not.toMatch(/sr_frame|[a-f0-9]{64}/);
    }
  });

  it('asks nothing, and logs nothing, for a request without a ticket', async () => {
    const admin = await run('/admin/estate', OWNER);
    expect(admin.decision.xFrameOptions).toBe('DENY');
    expect(admin.calls).toEqual({ before: 0, after: 0 });
    expect(admin.log).toEqual([]);
    const page = await run('/projects', null);
    expect(page.decision.xFrameOptions).toBe('SAMEORIGIN');
    expect(page.calls).toEqual({ before: 0, after: 0 });
  });
});
