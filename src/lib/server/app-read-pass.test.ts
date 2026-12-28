import { describe, expect, it } from 'vitest';
import { READ_PASS_TTL_S, signReadPass, verifyReadPass } from './app-read-pass';
import { signAppWebSession, verifyAppWebSession } from './app-web-session';

const SECRET = 's'.repeat(40);
const NOW = 1_800_000_000_000;
const pass = signReadPass(SECRET, 'sr-casebook', 'Owner@X.test', NOW);

describe('the read pass', () => {
  it('names the owner to the one audience it was made for', () => {
    expect(verifyReadPass(SECRET, 'sr-casebook', pass, NOW + 1000)).toBe('owner@x.test');
    expect(verifyReadPass(SECRET, 'sr-wildmind', pass, NOW)).toBeNull();
  });
  it('lasts a minute, and cannot be made to last longer', () => {
    expect(verifyReadPass(SECRET, 'sr-casebook', pass, NOW + READ_PASS_TTL_S * 1000)).toBeNull();
    expect(verifyReadPass(SECRET, 'sr-casebook', signReadPass(SECRET, 'sr-casebook', 'owner@x.test', NOW + 3_600_000), NOW)).toBeNull();
  });
  it('is never made for, or taken by, an app with its own lane or with work notes', () => {
    for (const a of ['sr-drive', 'sr-health', 'sr-jkai', 'sr-workflows', 'sr-spend', 'sr-scribe-bridge', 'sr-spine']) {
      expect(() => signReadPass(SECRET, a, 'owner@x.test', NOW), a).toThrow();
      expect(verifyReadPass(SECRET, a, pass, NOW), a).toBeNull();
    }
  });
  it('refuses another secret, an edited field and junk', () => {
    expect(verifyReadPass('t'.repeat(40), 'sr-casebook', pass, NOW)).toBeNull();
    const parts = pass.split('.');
    parts[2] = Buffer.from('mallory@x.test').toString('base64url');
    for (const bad of [parts.join('.'), '', 'r1', 'r1.a.b.c.d', 'x'.repeat(2000), null, undefined]) expect(verifyReadPass(SECRET, 'sr-casebook', bad, NOW)).toBeNull();
  });
  it('is not an app session, nor an app session a pass', () => {
    expect(verifyAppWebSession(SECRET, 'sr-wildmind', signReadPass(SECRET, 'sr-wildmind', 'owner@x.test', NOW), NOW)).toBeNull();
    const session = signAppWebSession(SECRET, { audience: 'sr-wildmind', email: 'owner@x.test', deviceId: 'd' }, NOW).value;
    expect(verifyReadPass(SECRET, 'sr-wildmind', session, NOW)).toBeNull();
  });
});
