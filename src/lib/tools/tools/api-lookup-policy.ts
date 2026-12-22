import { normalisePrincipal, type ToolPrincipal } from '../invoke-contract';

/**
 * What makes a call to an outside service a plain look-up, which nobody has to
 * approve. PURE.
 *
 * Until 2026-12-22 `api_call` and `api_integration_call` were one tool each for
 * reading and writing, so both were the destructive tier and every weather
 * forecast, map search and train time raised an approval card: six of the seven
 * cards on the day this was written. They are look-ups now and refuse anything
 * else; `api_send` and `api_integration_send` are the ones that change things,
 * and those always ask.
 *
 * A look-up may do no more than `fetch_url`, which reads any public page
 * without asking: a GET, nothing in the body, no header that could turn it into
 * something else. One more thing is allowed, and only while John is in the
 * conversation: carrying one of his keys. Which hosts, paths and methods a key
 * may go to is his own setting and is enforced where the key is read
 * (`$lib/secrets/registry`, `./api-auth-env`); this only decides who may ask.
 */
export interface LookupFacts {
  method?: string;
  url: string;
  headers?: Record<string, string>;
  body?: unknown;
  /** The entry authenticates, so the request would go out with a key of his. */
  carriesKey: boolean;
  /** John is in this conversation (`isOwnerPresent`). */
  ownerPresent: boolean;
}

/** Headers that only say how to answer. Any other could change what is asked. */
const HARMLESS_HEADERS = new Set(['accept', 'accept-language', 'user-agent', 'content-type']);
/** Query names some servers read as "treat this GET as a DELETE". */
const OVERRIDE_PARAMS = new Set(['_method', 'x-http-method-override', 'x-http-method', 'x-method-override']);

function isEmpty(value: unknown): boolean {
  if (value === undefined || value === null || value === '') return true;
  return typeof value === 'object' && Object.keys(value as object).length === 0;
}

/** Null for a plain look-up; otherwise the sentence that says what to do instead. */
export function lookupRefusal(facts: LookupFacts, sendTool: string): string | null {
  const instead = `Use ${sendTool}, which John approves before it runs.`;
  const method = (facts.method ?? 'GET').trim().toUpperCase() || 'GET';
  if (method !== 'GET' && method !== 'HEAD') return `A look-up only reads, and ${method} can change something at the other end. ${instead}`;
  if (!isEmpty(facts.body)) return `A look-up sends nothing in the body. ${instead}`;
  const header = Object.keys(facts.headers ?? {}).find((h) => !HARMLESS_HEADERS.has(h.trim().toLowerCase()));
  if (header) return `A look-up does not send the header "${header}". ${instead}`;
  let url: URL;
  try {
    url = new URL(facts.url);
  } catch {
    return `"${facts.url.slice(0, 200)}" is not a usable address.`;
  }
  if (url.username || url.password) return 'A look-up address cannot carry a sign-in.';
  if ([...url.searchParams.keys()].some((k) => OVERRIDE_PARAMS.has(k.toLowerCase()))) {
    return `That address asks the server to treat a look-up as something else. ${instead}`;
  }
  if (facts.carriesKey && !facts.ownerPresent) {
    return "That service needs one of John's keys, and he is not in this conversation. Ask again in /jkai or the app.";
  }
  return null;
}

/** Is the owner himself in the conversation this call serves? No principal means nobody is. */
export function isOwnerPresent(principal: ToolPrincipal | undefined): boolean {
  if (!principal) return false;
  const p = normalisePrincipal(principal);
  return p.principalId === 'owner' && p.attended;
}
