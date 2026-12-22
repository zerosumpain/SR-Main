// src/lib/secrets/credential-input.ts
//
// What the owner typed, turned into what may be written. Pure: no database, so
// the decisions that matter — which keys make it into a stored credential set,
// and where the resulting row may be sent — are testable on their own.
//
// The binding is never taken from the form. It comes from the plan the server
// built (`planForCreate`, `planForUpdate`), and the owner contributes only:
//
//   * the values, for exactly the boxes the plan declared;
//   * the hostname, on the paths where the plan says so. `hostEditable` is a
//     host jkai suggested, which the owner confirms or corrects, and
//     `hostFromField` is one they were issued (a Kafka broker) that no code
//     table could know;
//   * on a change of binding, each newly reachable hostname typed out.
//
// NO MESSAGE HERE QUOTES WHAT WAS TYPED. A key pasted into the wrong box is
// still a key, and these sentences go to a screen.

import { CredentialSpecError, hostFromEndpoint, type CreateWrite, type UpdatePlan } from './credential-requests';
import { normaliseHost } from './host-match';
import type { SecretBinding } from './registry';

/**
 * Whether this could be a service's address: dotted labels ending in a real
 * kind of ending, or an IPv4 address.
 *
 * Stricter than the registry's own rule on purpose. `eyJhbGciOi.eyJzdWIi.4pcPy`
 * is dotted too, and a token pasted into the address box would be kept in the
 * clear as the credential's host. No address ends in forty mixed characters.
 */
export function isServiceAddress(host: string): boolean {
  const h = normaliseHost(host);
  if (h.length > 253) return false;
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(h)) return true;
  return /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+([a-z]{2,24}|xn--[a-z0-9-]{2,59})$/.test(h);
}

const NOT_AN_ADDRESS = 'That does not look like an address. It should be something like api.example.com.';

/**
 * Turn what the owner typed into the value and host binding to write.
 *
 * Throws `CredentialSpecError` for anything the owner can fix by typing more;
 * the endpoint reports those as a 400 with the message unchanged.
 */
export function resolveCreateInput(
  plan: CreateWrite,
  body: { value?: unknown; fields?: unknown; host?: unknown },
): { value: string; allowedHosts: string[] } {
  const rawFields = (body.fields ?? {}) as Record<string, unknown>;

  // Only keys the catalogue declared. The page cannot add a field to a stored
  // credential set, and it cannot rename one.
  const typed: Record<string, string> = {};
  for (const key of plan.fieldKeys) {
    const v = String(rawFields[key] ?? '').trim();
    if (v) typed[key] = v;
  }

  let value: string;
  if (plan.assemble === 'json') {
    const missing = plan.requiredFieldKeys.filter((k) => !typed[k]);
    if (missing.length) throw new CredentialSpecError(`these are still empty: ${missing.join(', ')}`);
    value = JSON.stringify(typed);
  } else {
    // A single-value credential may arrive either way — as `value`, or as the
    // one field the catalogue declared.
    const single = typeof body.value === 'string' ? body.value.trim() : '';
    value = single || typed[plan.fieldKeys[0]] || '';
    if (!value) throw new CredentialSpecError('value is required');
    if (plan.fieldKeys[0]) typed[plan.fieldKeys[0]] = value;
  }

  let allowedHosts = plan.allowedHosts;
  if (plan.hostFromField) {
    // A credential that names its own endpoint (a Kafka broker issued per
    // subscription). The binding is read out of what the owner pasted.
    const host = hostFromEndpoint(typed[plan.hostFromField]);
    if (!host) {
      throw new CredentialSpecError(
        `the credential is bound to the host in "${plan.hostFromField}", and nothing host-shaped was entered there. ` +
          `Paste the endpoint exactly as the vendor shows it.`,
      );
    }
    if (!isServiceAddress(host)) throw new CredentialSpecError(NOT_AN_ADDRESS);
    allowedHosts = [host];
  } else if (plan.hostEditable) {
    // The `custom` path: jkai suggested a host, the owner confirmed or corrected
    // it in the form. Blank is refused rather than defaulted — an unbound
    // credential is exactly what `validateHosts` exists to prevent.
    const host = hostFromEndpoint(body.host);
    if (!host) {
      throw new CredentialSpecError(
        'the API hostname is required — it is what stops the credential being sent anywhere else',
      );
    }
    if (!isServiceAddress(host)) throw new CredentialSpecError(NOT_AN_ADDRESS);
    allowedHosts = [host];
  }

  return { value, allowedHosts };
}

const normHost = (h: unknown) => normaliseHost(String(h ?? '').trim());

/**
 * The binding to actually write, given which hostnames the owner typed.
 *
 * Both directions fail towards LESS reach:
 *
 *   * a host the plan never proposed cannot be added by typing it — the result
 *     is built from `plan.binding`, and `confirmed` only ever filters it;
 *   * a proposed host the owner did NOT type is dropped, so a half-confirmed
 *     proposal lands as the part they agreed to instead of all of it.
 *
 * Hosts the credential could already reach are untouched: they are not in
 * `requiresTypedHosts`, so no amount of typing (or not typing) affects them.
 */
export function bindingAfterConfirmation(
  plan: Pick<UpdatePlan['write'], 'binding' | 'requiresTypedHosts'>,
  confirmedHosts: unknown,
): SecretBinding {
  const binding = plan.binding;
  if (!binding) throw new Error('bindingAfterConfirmation called on a value-only plan');

  const typed = new Set((Array.isArray(confirmedHosts) ? confirmedHosts : []).map(normHost));
  const unconfirmed = plan.requiresTypedHosts.filter((h) => !typed.has(normHost(h)));

  return {
    ...binding,
    allowedHosts: binding.allowedHosts.filter((h) => !unconfirmed.some((u) => normHost(u) === normHost(h))),
  };
}
