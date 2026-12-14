import { describe, expect, it } from 'vitest';
import { framePolicy, withFrameAncestors, type FrameRequest } from './frame-policy';

const REFUSE = { xFrameOptions: 'DENY', frameAncestors: "'none'", noReferrer: false };
const OPEN = { xFrameOptions: 'SAMEORIGIN', frameAncestors: null, noReferrer: false };
const STUDIO_OPEN = { xFrameOptions: 'SAMEORIGIN', frameAncestors: null, noReferrer: true };

const studio = (over: Partial<FrameRequest> = {}): FrameRequest => ({
  path: '/admin/estate',
  isOwner: true,
  ticketValid: true,
  dest: 'iframe',
  site: 'same-origin',
  ...over,
});

describe('who may frame a response', () => {
  it('opens an admin page to the studio: owner, valid ticket, same-origin iframe', () => {
    expect(framePolicy(studio())).toEqual(STUDIO_OPEN);
    expect(framePolicy(studio({ path: '/admin/content/blog/12' }))).toEqual(STUDIO_OPEN);
    // A browser that sends no fetch metadata is not refused for that alone.
    expect(framePolicy(studio({ dest: null, site: null }))).toEqual(STUDIO_OPEN);
  });

  it('refuses an admin page when any one condition is missing', () => {
    expect(framePolicy(studio({ isOwner: false }))).toEqual(REFUSE);
    expect(framePolicy(studio({ ticketValid: false }))).toEqual(REFUSE);
    expect(framePolicy(studio({ dest: 'document' }))).toEqual(REFUSE);
    expect(framePolicy(studio({ dest: 'embed' }))).toEqual(REFUSE);
    expect(framePolicy(studio({ site: 'same-site' }))).toEqual(REFUSE);
    expect(framePolicy(studio({ site: 'cross-site' }))).toEqual(REFUSE);
    expect(framePolicy(studio({ site: 'none' }))).toEqual(REFUSE);
  });

  it('never opens the sign-in page, the API or the studio itself', () => {
    expect(framePolicy(studio({ path: '/login' }))).toEqual(REFUSE);
    expect(framePolicy(studio({ path: '/api/admin/thing' }))).toEqual(REFUSE);
    expect(framePolicy(studio({ path: '/admin/estate/design-system/studio' }))).toEqual(REFUSE);
  });

  it('keeps every other answer it gave before', () => {
    const anyone = { isOwner: false, ticketValid: false, dest: null, site: null };
    expect(framePolicy({ path: '/admin', ...anyone })).toEqual(REFUSE);
    expect(framePolicy({ path: '/login', ...anyone })).toEqual(REFUSE);
    expect(framePolicy({ path: '/api/health', ...anyone })).toEqual(REFUSE);
    expect(framePolicy({ path: '/projects', ...anyone })).toEqual(OPEN);
    expect(framePolicy({ path: '/', ...anyone })).toEqual(OPEN);
    expect(framePolicy({ path: '/api/jkai/proxy/abc/index.html', ...anyone })).toEqual(OPEN);
    expect(framePolicy({ path: '/api/webframe/render', ...anyone })).toEqual(OPEN);
    expect(framePolicy({ path: '/api/files/42/download', ...anyone })).toEqual(OPEN);
  });
});

describe('frame-ancestors in a CSP', () => {
  it('replaces the directive, or adds it', () => {
    expect(withFrameAncestors("default-src 'self'; frame-ancestors 'self'; form-action 'self'", "'none'")).toBe(
      "default-src 'self'; form-action 'self'; frame-ancestors 'none'",
    );
    expect(withFrameAncestors("default-src 'self'", "'none'")).toBe("default-src 'self'; frame-ancestors 'none'");
  });
});
