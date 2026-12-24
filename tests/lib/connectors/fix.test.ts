import { describe, expect, it } from 'vitest';
import { fixFor, type FixInput } from '$lib/connectors/fix';
import { toAttentionItem, type ConnectorMark } from '$lib/connectors/watch-core';

// The details below are what the probes write (`probes.ts`), so each case is a
// way that connection has broken or can.
const item = (over: Partial<FixInput>): FixInput => ({
  id: 'x',
  label: 'Thing',
  status: 'broken',
  detail: '',
  fixHint: null,
  fixUrl: 'https://strangeramblings.com/admin/connections',
  ...over,
});
const APPLE = 'integration:apple-calendar:0b6b7a0e-3d5f-4a8f-9a5a-0f1f2f3f4f5f';

describe('a connection that a typed key repairs', () => {
  it('Apple Calendar asks for a new app-specific password, and lets the Apple ID stand', () => {
    const fix = fixFor(item({ id: APPLE, status: 'auth_expired', detail: 'Invalid credentials: PROPFIND https://caldav.icloud.com returned 401 Unauthorized' }));
    expect(fix.web).toBeUndefined();
    expect(fix.form).toMatchObject({ id: APPLE, connection: APPLE, title: 'New Apple Calendar password', where: 'caldav.icloud.com', link: 'https://support.apple.com/en-us/102654' });
    expect(fix.form?.fields.map((f) => [f.name, f.secret, f.optional ?? false])).toEqual([
      ['password', true, false],
      ['username', false, true],
    ]);
    expect(fix.form?.jobId).toBeUndefined();
  });

  it('OpenRouter, ElevenLabs and Home Assistant ask for a new one only when the old one was turned down', () => {
    const cases: Array<[Partial<FixInput>, string]> = [
      [{ id: 'openrouter', detail: 'credits endpoint returned 401 Unauthorized' }, 'key'],
      [{ id: 'openrouter', detail: 'no API key — every LLM call on the site will fail' }, 'key'],
      [{ id: 'elevenlabs', detail: 'ElevenLabs answered 401' }, 'key'],
      [{ id: 'home-assistant', detail: 'https://ha.example.ts.net returned 401 Unauthorized' }, 'token'],
    ];
    for (const [over, name] of cases) {
      const { form, web } = fixFor(item(over));
      expect(web).toBeUndefined();
      expect(form?.connection).toBe(over.id);
      expect(form?.fields).toMatchObject([{ name, secret: true }]);
    }
  });
});

describe('a connection no typed key repairs offers no box to type in', () => {
  it('when the service is down there is nothing to press, and it says so', () => {
    for (const over of [
      { id: 'openrouter', detail: 'credits endpoint returned 502 Bad Gateway' },
      { id: 'openrouter', detail: 'probe threw: fetch failed' },
      { id: 'elevenlabs', detail: 'ElevenLabs answered 503' },
      { id: 'home-assistant', detail: 'https://ha.example.ts.net returned 502 Bad Gateway' },
      { id: 'home-assistant', detail: 'probe threw: This operation was aborted' },
      { id: 'whatsapp', detail: 'WhatsApp worker http://wa:3010 unreachable — nothing owns the session' },
      { id: 'apple-health', detail: 'latest metric 3 days ago' },
      { id: 'ha-sensors', detail: 'all 9 temperature/humidity sensors are unavailable' },
      { id: 'tavily', detail: 'no key — research returns 0 sources and reports "complete"' },
    ]) {
      const fix = fixFor(item(over));
      expect(fix, over.id).toEqual({ note: expect.any(String) });
    }
  });

  it('a sign-in goes to the page that asks for it, as a whole address', () => {
    const at = (over: Partial<FixInput>) => fixFor(item(over)).web?.url;
    expect(at({ id: 'gmail:1', status: 'auth_expired', detail: 'Gmail token refresh failed: invalid_grant' })).toBe('https://strangeramblings.com/api/gmail/connect');
    expect(at({ id: 'google-drive', label: 'Google Drive', detail: 'Google answered 403' })).toBe('https://strangeramblings.com/api/gmail/connect');
    expect(at({ id: 'whoop', status: 'auth_expired', detail: '401 Unauthorized · last good sync 2 days ago' })).toBe('https://strangeramblings.com/api/health/whoop/connect');
    expect(at({ id: 'whoop', detail: 'a token is stored but refreshing it failed — see the service log' })).toBe('https://strangeramblings.com/api/health/whoop/connect');
    expect(at({ id: 'whoop', detail: 'the last sync failed · last good sync 5h ago' })).toBe('https://strangeramblings.com/admin/connections#whoop');
    expect(at({ id: 'whoop', detail: 'Whoop has marked the API application inactive · last good sync 5h ago' })).toBe('https://developer.whoop.com/');
    expect(at({ id: 'openrouter', detail: 'key valid — $0.40 credit remaining — LLM calls will start failing' })).toBe('https://openrouter.ai/settings/credits');
    expect(at({ id: 'oauth:truelayer', detail: 'credentials stored, but no "truelayer" reference row' })).toBe('https://strangeramblings.com/admin/connections/credentials');
  });

  it('WhatsApp says the page has to be on another screen, because the phone is the camera', () => {
    const fix = fixFor(item({ id: 'whatsapp', detail: 'WhatsApp worker is reachable but the session is disconnected' }));
    expect(fix.form).toBeUndefined();
    expect(fix.web?.url).toBe('https://strangeramblings.com/whatsapp/connection');
    expect(fix.note).toContain('another screen');
  });

  it('a calendar test that failed for another reason is tested again, not given a new password', () => {
    const fix = fixFor(item({ id: APPLE, detail: 'fetch failed' }));
    expect(fix.form).toBeUndefined();
    expect(fix.web?.label).toBe('Test it again');
  });

  it('anything new falls back to the page and the hint its probe gave', () => {
    expect(fixFor(item({ id: 'integration:thing:9', fixUrl: 'https://strangeramblings.com/x', fixHint: 'Re-enter the credential' }))).toEqual({
      web: { url: 'https://strangeramblings.com/x', label: 'Fix it on the site' },
      note: 'Re-enter the credential',
    });
    // An id that is a word every object has is not a connector.
    expect(fixFor(item({ id: 'constructor' })).web?.label).toBe('Fix it on the site');
  });
});

it('no sentence a person reads has a colon or a dash doing a full stop’s job', () => {
  const mark = (key: string, detail: string, auth = false): ConnectorMark => ({
    key, label: 'Google Drive', group: 'G', auth, detail, fixHint: null, fixUrl: null, brokenSince: '2026-12-01T00:00:00Z', strikes: 3, lastNotifiedAt: null, checkedAt: '2026-12-01T00:00:00Z',
  });
  const every = [
    mark(APPLE, '401', true), mark(APPLE, 'fetch failed'), mark('openrouter', '401'), mark('openrouter', 'no API key'), mark('openrouter', '$0.40 credit remaining'),
    mark('openrouter', '502'), mark('home-assistant', '401'), mark('home-assistant', '502'), mark('elevenlabs', '401'), mark('elevenlabs', '500'), mark('gmail:1', '', true),
    mark('gmail:1', 'fetch failed'), mark('google-drive', '403'), mark('whoop', '401', true), mark('whoop', 'application inactive'), mark('whoop', 'x'), mark('whatsapp', 'unreachable'),
    mark('whatsapp', 'qr_pending'), mark('oauth:paypal', ''), mark('tavily', ''), mark('apple-health', ''), mark('ha-sensors', ''),
  ];
  for (const fix of every.map((m) => fixFor(toAttentionItem(m)))) {
    const said = [fix.note, fix.web?.label, fix.form?.title, fix.form?.why, fix.form?.note, ...(fix.form?.fields.flatMap((f) => [f.label, f.hint]) ?? [])];
    for (const words of said) expect(words ?? '').not.toMatch(/[:;—–]/);
  }
});
