import { describe, expect, it } from 'vitest';
import { FRAME_TICKET_TTL_SECONDS, issueFrameTicket, verifyFrameTicket } from './frame-ticket';
import { issueVncAccessTicket } from './vnc-ticket';

describe('studio frame tickets', () => {
  const now = 1_788_472_800_000;
  const secret = 'auth-secret';

  it('accepts a freshly issued ticket, until it expires', () => {
    const ticket = issueFrameTicket(secret, now);
    expect(verifyFrameTicket(ticket, secret, now)).toBe(true);
    expect(verifyFrameTicket(ticket, secret, now + (FRAME_TICKET_TTL_SECONDS - 1) * 1000)).toBe(true);
    expect(verifyFrameTicket(ticket, secret, now + (FRAME_TICKET_TTL_SECONDS + 1) * 1000)).toBe(false);
  });

  it('rejects one from further in the future than it issues', () => {
    const ticket = issueFrameTicket(secret, now + 60 * 60 * 1000);
    expect(verifyFrameTicket(ticket, secret, now)).toBe(false);
  });

  it('rejects tampering and the wrong key', () => {
    const ticket = issueFrameTicket(secret, now);
    const [expires, nonce, sig] = ticket.split('.');
    const flip = (s: string) => (s[0] === '0' ? '1' : '0') + s.slice(1);
    expect(verifyFrameTicket(`${expires}.${nonce}.${flip(sig)}`, secret, now)).toBe(false);
    expect(verifyFrameTicket(`${expires}.${flip(nonce)}.${sig}`, secret, now)).toBe(false);
    expect(verifyFrameTicket(`${Number(expires) + 60}.${nonce}.${sig}`, secret, now)).toBe(false);
    expect(verifyFrameTicket(ticket + '0', secret, now)).toBe(false);
    expect(verifyFrameTicket(ticket, 'wrong-secret', now)).toBe(false);
  });

  it('rejects a ticket signed for another purpose', () => {
    expect(verifyFrameTicket(issueFrameTicket(secret, now, 'something-else'), secret, now)).toBe(false);
    // Same shape, same key, another helper: still no.
    expect(verifyFrameTicket(issueVncAccessTicket(secret, now), secret, now)).toBe(false);
  });

  it('rejects nothing at all, and refuses to mint without a key', () => {
    expect(verifyFrameTicket(null, secret, now)).toBe(false);
    expect(verifyFrameTicket('', secret, now)).toBe(false);
    expect(verifyFrameTicket(issueFrameTicket(secret, now), undefined, now)).toBe(false);
    expect(() => issueFrameTicket('', now)).toThrow();
  });
});
