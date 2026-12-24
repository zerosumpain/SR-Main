import type { Actions, PageServerLoad } from './$types';
import { fail } from '@sveltejs/kit';
import { probeAll } from '$lib/connectors/probes';
import { needsResync, sortReports } from '$lib/connectors/types';
import { ownerGmailWhere } from '$lib/integrations/gmail/owner-accounts';
import { desc, inArray } from 'drizzle-orm';
import { db } from '$lib/db';
import { gmailAccounts, healthSyncJobs } from '$lib/db/schema';

/** What a row opens to. Neither read may stop the page saying what is wrong. */
async function details() {
  const quietly = (name: string) => (err: unknown) => {
    console.error(`[admin/connections] ${name}:`, err instanceof Error ? err.message : err);
    return [];
  };
  const [accounts, jobs] = await Promise.all([
    db
      .select({ id: gmailAccounts.id, email: gmailAccounts.email, scopes: gmailAccounts.scopes, since: gmailAccounts.createdAt })
      .from(gmailAccounts)
      .where(ownerGmailWhere())
      .catch(quietly('gmail accounts')),
    db.select().from(healthSyncJobs).where(inArray(healthSyncJobs.service, ['whoop', 'all'])).orderBy(desc(healthSyncJobs.startedAt)).limit(1).catch(quietly('backfills')),
  ]);
  return {
    gmail: accounts.map((a) => ({ ...a, since: new Date(a.since).toISOString() })),
    // A failed query's message carries every id it asked about.
    backfill: jobs[0] ? { ...jobs[0], errorMessage: jobs[0].errorMessage?.slice(0, 300) ?? null } : null,
  };
}

// Owner-gated by hooks. Every row is probed live on load — the point of this
// page is that it never repeats a stored status column back at you.
//
// The fix buttons are form actions rather than a new /api/connectors route so
// they inherit this page's gate: there is no new authenticated surface to get
// wrong, and nothing here is reachable without already being on the page.
export const load: PageServerLoad = async ({ url }) => {
  const [probed, opened] = await Promise.all([probeAll(), details()]);
  const reports = sortReports(probed);
  const accounts = reports.filter((r) => r.tier === 'account');
  return {
    ...opened,
    // Google and Whoop send him back here with one of these.
    connected: url.searchParams.get('connected'),
    refused: url.searchParams.get('error'),
    reports,
    accounts,
    services: reports.filter((r) => r.tier === 'service'),
    attention: needsResync(reports).length,
    counts: {
      broken: reports.filter((r) => r.status === 'broken').length,
      degraded: reports.filter((r) => r.status === 'degraded').length,
      ok: reports.filter((r) => r.status === 'ok').length,
      unconfigured: reports.filter((r) => r.status === 'unconfigured').length,
    },
  };
};

/** Every action reports back on the row it was fired from. */
function done(key: string, message: string) {
  return { ok: true, key, message };
}

export const actions: Actions = {
  /** Pull from Whoop right now. Incremental — one page, not a backfill. */
  resync: async ({ request }) => {
    const f = await request.formData();
    const key = String(f.get('key') ?? '');
    const service = String(f.get('service') ?? '');
    if (service !== 'whoop') {
      return fail(400, { ok: false, key, error: 'unknown service' });
    }

    const { syncWhoop } = await import('$lib/server/health-service');
    let result: Awaited<ReturnType<typeof syncWhoop>>;
    try {
      result = await syncWhoop();
    } catch (error) {
      return fail(502, {
        ok: false,
        key,
        error: error instanceof Error ? error.message : 'Health sync is unavailable',
      });
    }

    if (!result.success) {
      return fail(400, {
        ok: false,
        key,
        error: result.errors[0] ?? 'the sync failed and gave no reason',
      });
    }
    return done(key, `synced ${result.recordsSynced} record${result.recordsSynced === 1 ? '' : 's'}`);
  },

  /** Prove a Gmail account can actually read mail, not just refresh a token. */
  gmailTest: async ({ request }) => {
    const f = await request.formData();
    const key = String(f.get('key') ?? '');
    const id = Number(key.split(':')[1]);
    if (!Number.isFinite(id)) return fail(400, { ok: false, key, error: 'bad account id' });

    const { db } = await import('$lib/db');
    const { gmailAccounts } = await import('$lib/db/schema');
    const { eq } = await import('drizzle-orm');
    const [acct] = await db.select().from(gmailAccounts).where(ownerGmailWhere(eq(gmailAccounts.id, id))).limit(1);
    if (!acct) return fail(404, { ok: false, key, error: 'account not found' });

    try {
      const { gmailService } = await import('$lib/integrations/gmail/service');
      const ids = await gmailService.listMessages(acct, 'newer_than:1d', 5);
      return done(key, `read ${ids.length} message${ids.length === 1 ? '' : 's'} from the last day`);
    } catch (err) {
      return fail(400, { ok: false, key, error: err instanceof Error ? err.message : String(err) });
    }
  },

  /** Run an integration adapter's own health check and record the verdict. */
  testIntegration: async ({ request }) => {
    const f = await request.formData();
    const key = String(f.get('key') ?? '');
    const integrationType = String(f.get('integrationType') ?? '');
    const credentialId = String(f.get('credentialId') ?? '');
    if (!integrationType || !credentialId) {
      return fail(400, { ok: false, key, error: 'missing integration or credential' });
    }

    const { getIntegrationAdapter } = await import('$lib/integrations/registry');
    const { updateCredential } = await import('$lib/integrations/credentials');
    const adapter = getIntegrationAdapter(integrationType);
    if (!adapter?.testCredential) {
      return fail(400, { ok: false, key, error: `${integrationType} has no test handler` });
    }

    try {
      await adapter.testCredential(credentialId);
      await updateCredential(credentialId, {
        lastTestedAt: new Date(),
        lastTestStatus: 'ok',
        lastTestError: null,
      });
      return done(key, 'connected — credentials accepted');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await updateCredential(credentialId, {
        lastTestedAt: new Date(),
        lastTestStatus: 'failed',
        lastTestError: msg,
      });
      return fail(400, { ok: false, key, error: msg });
    }
  },

  /**
   * Trade the stored credentials for a live access token.
   *
   * Only ever on an explicit click. TrueLayer rotates its refresh token on
   * every exchange and the new one is written back into the vault row, so this
   * is a write dressed as a test — running it on page load would churn the
   * credential on every visit.
   */
  testOauthSecret: async ({ request }) => {
    const f = await request.formData();
    const key = String(f.get('key') ?? '');
    const provider = String(f.get('provider') ?? '');
    if (provider !== 'truelayer' && provider !== 'paypal') {
      return fail(400, { ok: false, key, error: 'unknown provider' });
    }

    try {
      const { getOAuthAccessToken } = await import('$lib/secrets/oauth-refresh');
      const token = await getOAuthAccessToken(provider);
      return done(key, `exchange succeeded — access token issued (${token.length} chars, not shown)`);
    } catch (err) {
      return fail(400, { ok: false, key, error: err instanceof Error ? err.message : String(err) });
    }
  },
};
