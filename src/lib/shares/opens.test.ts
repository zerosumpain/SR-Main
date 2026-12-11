import { describe, expect, it, vi } from 'vitest';

vi.mock('$lib/db', () => ({ db: { execute: vi.fn() } }));

import { openFromRequest, referrerHost, safeSharePath } from './opens';

const TOKEN = 'Q2hhbmdlTWVQbGVhc2VUaGlzSXNBVG9rZW4xMjM0NTY3';
const SECRET = 's'.repeat(40);

describe('share opens', () => {
  it('keeps only the referring host', () => {
    expect(referrerHost('https://mail.google.com/mail/u/0/#inbox/FMfcg')).toBe('mail.google.com');
    expect(referrerHost('https://WWW.LinkedIn.com/')).toBe('www.linkedin.com');
    expect(referrerHost('android-app://com.slack/')).toBe('com.slack');
    expect(referrerHost('')).toBeNull();
    expect(referrerHost('javascript:alert(1)')).toBeNull();
    expect(referrerHost('not a url')).toBeNull();
  });

  it('drops the query and blanks the token in a landing path', () => {
    expect(safeSharePath(`/deepdive/share/${TOKEN}`, TOKEN)).toBe('/deepdive/share/…');
    expect(safeSharePath('/projects/spine/case/3?t=abc&x=1', null)).toBe('/projects/spine/case/3');
    // Token-shaped runs are blanked even when the caller did not name the token.
    expect(safeSharePath(`/follow/${TOKEN}`)).toBe('/follow/…');
    expect(safeSharePath('relative', null)).toBeNull();
  });

  it('labels and hashes a request; nothing raw survives', () => {
    const req = new Request(`https://strangeramblings.com/follow/${TOKEN}?x=1`, {
      headers: {
        'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
        'cf-connecting-ip': '198.51.100.7',
        'cf-ipcountry': 'gb',
        referer: 'https://l.facebook.com/l.php?u=x',
      },
    });
    const f = openFromRequest(req, '127.0.0.1', SECRET, { token: TOKEN });
    expect(f.agent).toBe('Safari · iPhone');
    expect(f.country).toBe('GB');
    expect(f.referrer).toBe('l.facebook.com');
    expect(f.path).toBe('/follow/…');
    expect(f.visitorHash).toMatch(/^[0-9a-f]{32}$/);
    expect(f.networkHash).toMatch(/^[0-9a-f]{16}$/);
    expect(JSON.stringify(f)).not.toContain('198.51.100');
    expect(JSON.stringify(f)).not.toContain(TOKEN);
  });

  it('labels a link previewer as one', () => {
    const req = new Request('https://strangeramblings.com/follow/x', { headers: { 'user-agent': 'WhatsApp/2.23.20.0 A' } });
    expect(openFromRequest(req, '', SECRET).agent).toBe('Preview · WhatsApp');
  });
});

describe('noting an open from a request event', () => {
  it('never throws, whatever the event lacks', async () => {
    const { noteShareOpenFrom } = await import('./opens');
    expect(() => noteShareOpenFrom('route', 'r1', {} as never, SECRET)).not.toThrow();
    expect(() => noteShareOpenFrom('route', 'r1', { request: new Request('https://x.test/follow/a'), getClientAddress: () => { throw new Error('no adapter'); } }, SECRET)).not.toThrow();
  });
});
