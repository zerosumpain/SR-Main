/** The name in a sender's address: `email.sportsdirect.com` → `sportsdirect`, `c.boots.co.uk` → `boots`. PURE. */
export function shopStem(domain: string | null): string {
  const parts = (domain ?? '').toLowerCase().split('.').filter(Boolean);
  if (parts.length < 2) return '';
  const two = parts.length > 2 && /^(?:co|com|org|net|ltd|plc)$/.test(parts[parts.length - 2]) && parts[parts.length - 1].length === 2;
  return (parts[parts.length - (two ? 3 : 2)] ?? '').replace(/[^a-z0-9]/g, '');
}
