import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { nativeCredentials } from '$lib/db/schema';
import { DEVICE_TOKEN_TTL_MS, PAIR_CODE_TTL_MS } from './native-auth';
import { clampLimit, isOwnerEmail } from './native-handler';
import { BYPASS_GUARDS, HOOK_BYPASSES, HOOK_EXACT_BYPASSES } from './gate-bypasses';

const NATIVE_ROUTES = 'src/routes/api/native';

/** Every `+server.ts` under the native tree, relative to the repo root. */
function nativeHandlers(dir = NATIVE_ROUTES): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(join(process.cwd(), dir))) {
    const rel = `${dir}/${entry}`;
    if (statSync(join(process.cwd(), rel)).isDirectory()) found.push(...nativeHandlers(rel));
    else if (entry === '+server.ts') found.push(rel);
  }
  return found;
}

describe('the native credential table', () => {
  it('stores a hash and a lifetime, never a secret', () => {
    expect(nativeCredentials.tokenHash).toBeDefined();
    expect(nativeCredentials.expiresAt).toBeDefined();
    expect(nativeCredentials.revokedAt).toBeDefined();
    expect(nativeCredentials.ownerEmail).toBeDefined();
    expect(nativeCredentials.kind).toBeDefined();
    // The column that would make the device list a credential store.
    expect((nativeCredentials as unknown as Record<string, unknown>).token).toBeUndefined();
  });

  it('cannot mint a row without an expiry', () => {
    // Drive's first capability table had this nullable and never wrote it, so
    // every link it minted was permanent and unkillable. `notNull` is what stops
    // a forgotten argument becoming a credential that outlives the phone.
    expect(nativeCredentials.expiresAt.notNull).toBe(true);
  });

  it('gives a pairing code minutes and a device token months', () => {
    expect(PAIR_CODE_TTL_MS).toBe(10 * 60 * 1000);
    expect(DEVICE_TOKEN_TTL_MS).toBe(90 * 24 * 60 * 60 * 1000);
    expect(PAIR_CODE_TTL_MS).toBeLessThan(DEVICE_TOKEN_TTL_MS);
  });
});

/**
 * The test that makes the tree bypass safe.
 *
 * `hooks.server.ts` lets everything under `/api/native/` past the session gate.
 * That is only defensible while every handler under it resolves its own
 * identity, so this asserts the property rather than trusting the next person
 * who adds a file to remember it.
 */
describe('every native route gates itself', () => {
  const handlers = nativeHandlers();

  it('finds the handlers at all', () => {
    // A traversal that silently found nothing would make every case below pass.
    expect(handlers.length).toBeGreaterThan(3);
  });

  /**
   * Registering from the app ($lib/server/registration): the Apple sign-in
   * takes no credential (it is how one is got, like /pair — guarded by
   * Apple's signature and a per-address ceiling), and withdrawing resolves
   * the device itself because a registrant is no member for
   * `withNativeAccess` to find. The update check (`app-update`) answers ANY
   * paired phone, member or registrant — it already has the app — so it calls
   * `identifyDevice` itself rather than owner-only `withDevice`.
   */
  const SELF_GATED = ['native/pair/+server.ts', 'native/register/apple/+server.ts', 'native/review-demo/+server.ts', 'native/companion-policy/+server.ts', 'native/session/+server.ts', 'native/app-update/+server.ts'];

  it.each(handlers.filter((p) => !SELF_GATED.some((s) => p.endsWith(s))))(
    '%s resolves a device identity',
    (path) => {
      const src = readFileSync(join(process.cwd(), path), 'utf8');
      expect(src.includes('withDevice(') || src.includes('withNativeAccess(') || src.includes('identifyDevice(')).toBe(true);
      // Exported without the wrapper round it — the shape that would answer
      // anyone who could reach the path.
      expect(src).not.toMatch(/export const (GET|POST|PUT|PATCH|DELETE)[^=]*=\s*async/);
    },
  );

  /**
   * The routes a MEMBER's phone may reach, named. `withNativeAccess` is how a
   * route opts in, and each one here was converted to scope itself exactly as
   * its web twin does; everything else stays on owner-only `withDevice`. A new
   * entry must be a deliberate edit to this list, not a wrapper swapped in
   * passing.
   */
  it('opens only the converted routes to members', () => {
    const opened = handlers
      .filter((p) => readFileSync(join(process.cwd(), p), 'utf8').includes('withNativeAccess('))
      .map((p) => p.slice(NATIVE_ROUTES.length))
      .sort();
    expect(opened).toEqual(
      [
        // Research: research:self, then the page's own rules per run and thing
        // (`requireResearchSession`, `requireArtefact`, or the page's handler itself).
        '/research/+server.ts',
        '/research/[id]/+server.ts',
        '/research/[id]/add/+server.ts',
        '/research/[id]/connections/+server.ts',
        '/research/[id]/control/+server.ts',
        '/research/[id]/findings/+server.ts',
        '/research/[id]/findings/[factId]/+server.ts',
        '/research/[id]/follow-up/+server.ts',
        '/research/[id]/graph/+server.ts',
        '/research/[id]/seen/+server.ts',
        '/research/[id]/sources/+server.ts',
        '/research/[id]/sources/[sourceId]/+server.ts',
        '/research/[id]/things/+server.ts',
        '/research/[id]/updates/+server.ts',
        '/research/checks/+server.ts',
        '/research/checks/[id]/+server.ts',
        '/research/new/+server.ts',
        '/research/studio/+server.ts',
        '/research/studio/drafts/+server.ts',
        '/research/studio/drafts/[artefactId]/+server.ts',
        '/research/things/+server.ts',
        '/research/things/[artefactId]/+server.ts',
        '/research/things/[artefactId]/file/+server.ts',
        '/research/things/[artefactId]/share/+server.ts',
        '/chat/attachments/+server.ts',
        '/chat/attachments/[id]/+server.ts',
        '/chat/conversations/+server.ts',
        '/chat/conversations/[id]/+server.ts',
        '/chat/conversations/[id]/messages/+server.ts',
        '/chat/conversations/[id]/model/+server.ts',
        '/companion-pair/+server.ts',
        // Drive on the phone: drive:self, and then only the caller's own space
        // and the family's shared folder ($lib/drive/app-lane) — never another
        // member's folder, and the owner's files only from the owner's phone.
        '/drive/+server.ts',
        '/drive/files/+server.ts',
        '/drive/files/[id]/+server.ts',
        // jkai on a file (analyse, extract entities): the wrapper resolves the
        // caller, then the relay 403s anyone but the owner (`requireOwner`).
        '/drive/files/[id]/analyse/+server.ts',
        '/drive/files/[id]/intel/+server.ts',
        // Info screen: a member gets the file and nulls for jkai's fields.
        '/drive/files/[id]/meta/+server.ts',
        // Grid tiles and the viewer: a JPEG of a picture the download would serve.
        '/drive/files/[id]/preview/+server.ts',
        '/drive/folders/+server.ts',
        // Photo sync's "which of these do you have?" — fingerprints only, the caller's own space.
        '/drive/have/+server.ts',
        // Photo search in Drive: the wrapper resolves the caller, then each
        // handler 403s anyone but the owner (`requirePhotoOwner`), as Drive's
        // photo lane does — never a member, nor the owner viewing as one.
        '/drive/photos/face/[id]/+server.ts',
        '/drive/photos/people/+server.ts',
        '/drive/photos/search/+server.ts',
        '/drive/photos/thumb/[id]/+server.ts',
        // Names in the caller's own space or the shared folder; contents hits owner-only.
        '/drive/search/+server.ts',
        // Resumable uploads for big videos and photos: the same two spaces,
        // relayed to SR-Drive with the same `x-sr-app-for` naming as files.
        '/drive/uploads/+server.ts',
        '/drive/uploads/[id]/+server.ts',
        '/drive/uploads/[id]/complete/+server.ts',
        // The family alarm: raise, stand down and list active alarms. The
        // forecast's audience (owner, or a family:circle/admin member via
        // `peopleViewerOf` + `familyCaller`); everyone else 403s. Standing one
        // down is the sender or the owner only.
        '/family/alarm/+server.ts',
        '/family/alarm/cancel/+server.ts',
        // The family backlog (Share → SR): the same audience, `familyCaller`
        // in each handler; everyone else 403s.
        '/family/backlog/+server.ts',
        '/family/backlog/[id]/+server.ts',
        '/family/backlog/[id]/cast/+server.ts',
        '/family/backlog/[id]/reaction/+server.ts',
        '/family/backlog/digest/+server.ts',
        // The travel desk's forecast. Scoped exactly as /home/people is: a
        // Family Circle / Family Admin member gets themselves and their wards.
        '/family/forecast/+server.ts',
        // "That's wrong" on a next move: the forecast's own audience, and only
        // a move that viewer's forecast is showing.
        '/family/forecast/feedback/+server.ts',
        // One person's moves looked back at: the forecast's own gate and
        // scope — a member asks after themselves and their wards, else 404.
        '/family/forecast/history/+server.ts',
        // Family steps and tasks: the owner or a family:circle/admin grant,
        // checked by `familyCaller` in each handler; everyone else 403s.
        '/family/steps/+server.ts',
        // "Ask everyone's phone" from the steps screen: the same audience;
        // a silent wake to the rest of the family, throttled family-wide.
        '/family/steps/ask/+server.ts',
        // Landgrab beside the steps board: the same audience, `familyCaller`
        // in each handler; SR-Health computes it over the service lane.
        '/family/landgrab/+server.ts',
        '/family/landgrab/changes/+server.ts',
        '/family/landgrab/explored/+server.ts',
        // "msg family": the same audience, `familyCaller` in each handler.
        '/family/messages/+server.ts',
        '/family/messages/[id]/+server.ts',
        '/family/messages/[id]/replies/+server.ts',
        '/family/messages/blocks/+server.ts',
        '/family/movement/+server.ts',
        // Family photos: the same audience, `familyCaller` in each handler;
        // a member sets or clears only their own (PUT/DELETE /family/photo).
        '/family/photo/+server.ts',
        '/family/photos/+server.ts',
        '/family/photos/[id]/+server.ts',
        '/family/tasks/+server.ts',
        '/family/tasks/[id]/+server.ts',
        '/games/+server.ts',
        '/games/[id]/+server.ts',
        '/games/[id]/stream/+server.ts',
        // The family games leaderboard: names and hashed player ids, games:self.
        '/games/leaderboard/+server.ts',
        // Games played with no internet, filed later: games:self; each result
        // is filed for the caller alone (their own player id), and View as is
        // refused by the gate because it is a write.
        '/games/offline-results/+server.ts',
        // Sitting down at a TV party from its QR (sr. tv): games:self, the
        // member joins as themselves only (their own player id).
        '/games/party/[code]/join/+server.ts',
        // Today's word and family question: games:self; plays are filed for the
        // caller alone (their own player id), and how others did is held back
        // until the caller has finished. Names and hashed ids only.
        '/games/daily/+server.ts',
        // Game ideas the family would like one day: games:self, then the
        // family (owner, circle or parent) in the handler; names only.
        '/games/suggestions/+server.ts',
        '/me/+server.ts',
        // A member's phone registers its APNs token here so their game
        // invites and household departures can be pushed to it. It stores a
        // token on the caller's own credential row and reads nothing.
        '/push/+server.ts',
        '/news/+server.ts',
        '/news/actions/+server.ts',
        '/news/story/[source]/[id]/+server.ts',
        '/news/topics/+server.ts',
        // A route walk shared live: whoever walks (owner or member) starts,
        // feeds and ends their own session (device-checked); reading one is
        // the walker, the owner, or the walker's followers via `journeyAccess`.
        // Routes the owner sent a member: each phone reads its own; sending is
        // refused in the handler unless the caller is the owner.
        '/route-gifts/+server.ts',
        '/route-gifts/[id]/+server.ts',
        '/route-session/+server.ts',
        '/route-session/[id]/+server.ts',
        '/route-session/[id]/end/+server.ts',
        '/route-session/[id]/fixes/+server.ts',
        // Trips (spec 2026-10-13, v5): open to the family — `nativeTripCaller`
        // (familyCaller) in each handler; anyone outside the family 403s, and
        // edits/approvals are gated per trip by `tripAccess`.
        '/trips/+server.ts',
        '/trips/[id]/+server.ts',
        '/trips/[id]/converse/+server.ts',
        '/trips/[id]/events/+server.ts',
        '/trips/[id]/ideas/+server.ts',
        // v8: the research pack (any family member reads; editors build) and
        // quick questions (members see and vote on family questions only).
        '/trips/[id]/pack/+server.ts',
        '/trips/[id]/questions/[qid]/+server.ts',
        // v8.1: a person's own question notifications for a trip, on or off.
        '/trips/[id]/question-pushes/+server.ts',
        '/trips/[id]/replan/+server.ts',
        '/trips/[id]/route/+server.ts',
        '/trips/[id]/suggestions/+server.ts',
        '/trips/[id]/suggestions/[sid]/+server.ts',
        // v8 decisions: reading is any family member; proposing, deciding,
        // undoing and editing the brief need `canEdit || canApprove` (403 otherwise).
        '/trips/[id]/brief/+server.ts',
        '/trips/[id]/decisions/+server.ts',
        '/trips/[id]/proposals/+server.ts',
        '/trips/[id]/proposals/[pid]/+server.ts',
        '/trips/[id]/undo/+server.ts',
        '/trips/[id]/versions/+server.ts',
        '/trips/jobs/[jobId]/+server.ts',
        // v8: "From your notes" — the owner's phone only; anyone else gets [].
        '/trips/notes/+server.ts',
      ].sort(),
    );
    // And none of them keeps an owner-only handler beside it by accident.
    for (const p of handlers.filter((h) => opened.includes(h.slice(NATIVE_ROUTES.length)))) {
      expect(readFileSync(join(process.cwd(), p), 'utf8')).not.toContain('withDevice(');
    }
  });

  it('gates the Apple sign-in on Apple’s signature and a ceiling, the owner on their own address', () => {
    const src = readFileSync(join(process.cwd(), `${NATIVE_ROUTES}/register/apple/+server.ts`), 'utf8');
    expect(src).toContain('verifyAppleIdentityToken');
    expect(src).toContain('rateLimit(');
    // Never through an alias: what each address gets is in apple-route.test.ts.
    expect(src).toMatch(/if \(!isOwnerEmail\(identity\.email\)\) \{\s*return json/);
  });

  it('keeps /pair as the only ungated path, and gates it another way', () => {
    const src = readFileSync(join(process.cwd(), `${NATIVE_ROUTES}/pair/+server.ts`), 'utf8');
    // It must answer a caller with no device token — that is what it is for —
    // so its guards are the single-use code, the allow-list re-check, and a
    // ceiling on guesses.
    expect(src).toContain('redeemPairingCode');
    expect(src).toContain('isOwnerEmail');
    expect(src).toContain('rateLimit');
  });

  it('keeps credential MINTING off the bypassed tree entirely', () => {
    // Minting lives under /admin/access (a person's page), behind the ordinary owner
    // gate. An endpoint that issues credentials must not sit behind the
    // exemption those credentials open.
    expect(handlers.some((p) => p.includes('devices'))).toBe(false);
  });
});

describe('the bypass is declared', () => {
  it('catalogues the native tree as a PREFIX', () => {
    expect(HOOK_BYPASSES).toContain('/api/native');
    expect(BYPASS_GUARDS['/api/native']).toBeTruthy();
  });

  /**
   * The orchestrator paths must stay EXACT.
   *
   * Listed as prefixes they drag `chat/active`, `chat/presence` and
   * `chat/[workflowId]` onto the anonymous surface with them — three routes
   * `hooks.server.ts` never opened, because it compares with `===`.
   * `check-public-routes` caught it; this keeps it caught.
   */
  it.each(['/api/workflows/orchestrator/chat', '/api/workflows/orchestrator/chat/stream'])(
    '%s is an exact bypass, never a prefix',
    (path) => {
      expect(HOOK_EXACT_BYPASSES).toContain(path);
      expect(HOOK_BYPASSES).not.toContain(path);
      expect(BYPASS_GUARDS[path]).toBeTruthy();
    },
  );

  it('never opens the orchestrator paths the phone does not use', () => {
    for (const sibling of [
      '/api/workflows/orchestrator/chat/active',
      '/api/workflows/orchestrator/chat/presence',
    ]) {
      expect(HOOK_BYPASSES).not.toContain(sibling);
      expect(HOOK_EXACT_BYPASSES).not.toContain(sibling);
    }
  });
});

describe('the owner re-check', () => {
  it('fails closed when the allow-list is empty or the email is blank', () => {
    // A token minted before an address left AUTH_ALLOWED_EMAILS must stop
    // working when the address does; the row cannot know that happened.
    expect(isOwnerEmail('')).toBe(false);
    expect(isOwnerEmail('   ')).toBe(false);
  });
});

describe('a caller cannot ask for an unbounded page', () => {
  it('clamps, floors and falls back', () => {
    expect(clampLimit('20', 40, 100)).toBe(20);
    expect(clampLimit('5000', 40, 100)).toBe(100);
    expect(clampLimit('0', 40, 100)).toBe(1);
    expect(clampLimit('-3', 40, 100)).toBe(1);
    expect(clampLimit('12.7', 40, 100)).toBe(12);
    expect(clampLimit(null, 40, 100)).toBe(40);
    expect(clampLimit('banana', 40, 100)).toBe(40);
  });
});

/**
 * The device lanes must be rate-limited too.
 *
 * The orchestrator's 10/min cap lives INSIDE the owner-gate block, and both
 * native lanes return before reaching it. Without an explicit limit a paired
 * phone could start chat turns without a ceiling — and every turn is a paid
 * model call, on a client that retries. This asserts the hook actually applies
 * one on both lanes rather than trusting the comment that says it does.
 */
describe('the phone is capped like a browser', () => {
  const hook = readFileSync(join(process.cwd(), 'src/hooks.server.ts'), 'utf8');

  it('applies a limit on the native tree and the orchestrator lane', () => {
    // Both bypasses must consult the shared limiter before resolving.
    const nativeLane = hook.slice(hook.indexOf("pathname.startsWith('/api/native/')"));
    expect(nativeLane.slice(0, 600)).toContain('rateLimited(');

    const chatLane = hook.slice(hook.indexOf("'/api/workflows/orchestrator/chat/stream'"));
    expect(chatLane.slice(0, 900)).toContain('rateLimited(');
  });

  it('keys the bucket on the DEVICE, not on a shared name', () => {
    // One phone stuck in a retry loop must not consume the browser's allowance.
    expect(hook).toContain('`device:${device.id}`');
  });

  it('has exactly one implementation of the limit decision', () => {
    // The owner gate had its own copy; two copies is how a ceiling drifts from
    // the table it is meant to enforce.
    //
    // Comments are stripped first: the RATE_LIMITS table's own note mentions
    // `RATE_LIMITS.find()` in prose, and counting that found a duplicate
    // implementation that does not exist.
    const code = hook
      .split('\n')
      .filter((line) => !line.trim().startsWith('//') && !line.trim().startsWith('*'))
      .join('\n');
    expect(code.match(/function rateLimited\(/g)?.length).toBe(1);
    expect(code.match(/RATE_LIMITS\.find\(/g)?.length).toBe(1);
  });

  it('sends a member device through the member gate, never the sessionless resolve', () => {
    // Sessionless is the OWNER to every chat helper. A member's phone that
    // reached `resolve(event)` from this lane would chat as John.
    const lane = hook.slice(hook.indexOf('const held = await memberDevice(event.request)'));
    const branch = lane.slice(0, lane.indexOf('// API routes return 401'));
    expect(branch.length).toBeGreaterThan(0);
    expect(branch).toContain("'jkai.chat:self'");
    expect(branch).toContain('actAsDeviceMember(event.locals, held)');
    expect(branch).toContain('`device:${held.identity.id}`');
    expect(branch).not.toContain('resolve(event)');
  });

  it('still exempts the pairing endpoint, which has its own ceiling', () => {
    expect(hook).toContain("pathname !== '/api/native/pair'");
  });
});
