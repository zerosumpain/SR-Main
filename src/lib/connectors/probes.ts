// Live probes for every connector the site depends on.
//
// Each probe does the cheapest thing that constitutes real evidence: a token
// refresh, a HEAD on an API, a freshness check against the table the data
// actually lands in. Where a live call is not affordable (a paid search API) the
// probe says so via `live: false` rather than implying it verified something.
import { whatsappBridgeUrl } from '$lib/config/whatsapp-bridge';
import type { ConnectorReport, ConnectorStatus, ConnectorTier } from './types';
import { ownerGmailWhere } from '$lib/integrations/gmail/owner-accounts';

const TIMEOUT_MS = 8000;

/** Wrap a probe so one broken integration cannot take down the dashboard. */
async function guard(
  key: string,
  label: string,
  group: string,
  tier: ConnectorTier,
  fn: () => Promise<Omit<ConnectorReport, 'key' | 'label' | 'group' | 'tier' | 'checkedAt' | 'ms'>>,
): Promise<ConnectorReport> {
  const started = Date.now();
  const base = { key, label, group, tier, checkedAt: new Date().toISOString() };
  try {
    const result = await fn();
    return { ...base, ...result, ms: Date.now() - started };
  } catch (err) {
    return {
      ...base,
      status: 'broken' as ConnectorStatus,
      detail: `probe threw: ${err instanceof Error ? err.message : String(err)}`,
      live: true,
      ms: Date.now() - started,
    };
  }
}

async function fetchWithTimeout(url: string, init?: RequestInit): Promise<Response> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

function agoLabel(ms: number): string {
  const mins = Math.round(ms / 60000);
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours}h ago`;
  return `${Math.round(hours / 24)} days ago`;
}

// ---------------------------------------------------------------------------
// Gmail — attempt a real token refresh. This is also self-healing: a successful
// refresh resets `status` to 'active', so an account marked auth_expired by a
// transient failure repairs itself the next time this page is opened.
// ---------------------------------------------------------------------------
async function probeGmail(): Promise<ConnectorReport[]> {
  const { db } = await import('$lib/db');
  const { gmailAccounts } = await import('$lib/db/schema');
  const accounts = await db.select().from(gmailAccounts).where(ownerGmailWhere());

  if (!accounts.length) {
    return [
      await guard('gmail', 'Gmail', 'Email', 'account', async () => ({
        status: 'unconfigured',
        detail: 'no account connected',
        live: false,
        impact: 'No mail triggers, no intel sweep, no mail the assistant can read or send',
        fixUrl: '/admin/connections',
        fixHint: 'Connect a Google account',
        actions: [{ kind: 'link', target: '/api/gmail/connect', label: 'Connect', primary: true }],
      })),
    ];
  }

  return Promise.all(
    accounts.map((acc) =>
      guard(`gmail:${acc.id}`, `Gmail · ${acc.email}`, 'Email', 'account', async () => {
        const { gmailService } = await import('$lib/integrations/gmail/service');
        // Re-authorising is a consent redirect, so it has to be a real
        // navigation rather than a form post.
        const reconnect = {
          kind: 'link' as const,
          target: '/api/gmail/connect',
          label: 'Reconnect',
          primary: true,
        };
        const impact = 'Mail triggers, the intel sweep and anything that sends mail all stall';
        try {
          const client = await gmailService.getAuthenticatedClient(acc);
          const gmail = gmailService.gmailClientFor(client);
          const profile = await gmail.users.getProfile({ userId: 'me' });
          return {
            status: 'ok' as ConnectorStatus,
            detail: `authenticated — ${profile.data.messagesTotal ?? '?'} messages in mailbox`,
            live: true,
            lastOkAt: new Date().toISOString(),
            impact,
            fixUrl: '/admin/connections',
            actions: [
              { kind: 'submit', target: 'gmailTest', label: 'Test fetch', busyLabel: 'Fetching…' },
            ],
          };
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          return {
            status: 'broken' as ConnectorStatus,
            detail: msg,
            live: true,
            impact,
            fixUrl: '/api/gmail/connect',
            fixHint: `Re-authorise ${acc.email} — this repairs the existing account, it does not create a duplicate`,
            actions: [reconnect],
          };
        }
      }),
    ),
  );
}

// ---------------------------------------------------------------------------
// Home Assistant — GET /api/ with the stored token.
// ---------------------------------------------------------------------------
async function probeHomeAssistant(): Promise<ConnectorReport> {
  return guard('home-assistant', 'Home Assistant', 'Home', 'service', async () => {
    const { db } = await import('$lib/db');
    const { homeAssistantConfig } = await import('$lib/db/schema');
    const { eq } = await import('drizzle-orm');
    const [cfg] = await db
      .select()
      .from(homeAssistantConfig)
      .where(eq(homeAssistantConfig.id, 'default'))
      .limit(1);

    if (!cfg?.token) {
      return {
        status: 'unconfigured' as ConnectorStatus,
        detail: 'no token stored',
        live: false,
        fixUrl: '/admin/connections',
        fixHint: 'Add a long-lived access token',
      };
    }

    const res = await fetchWithTimeout(`${cfg.url.replace(/\/$/, '')}/api/`, {
      headers: { Authorization: `Bearer ${cfg.token}` },
    });
    if (!res.ok) {
      return {
        status: 'broken' as ConnectorStatus,
        detail: `${cfg.url} returned ${res.status} ${res.statusText}`,
        live: true,
        fixHint: 'Check the Tailscale route and that the token is still valid',
      };
    }
    const entities = Array.isArray(cfg.entityRegistry) ? cfg.entityRegistry.length : 0;
    return {
      status: 'ok' as ConnectorStatus,
      detail: `${cfg.url} reachable — ${entities} entities in the cached registry`,
      live: true,
    };
  });
}

// ---------------------------------------------------------------------------
// Home Assistant sensors — entities a workflow depends on can go `unavailable`
// while HA itself is perfectly healthy, which is invisible above.
// ---------------------------------------------------------------------------
async function probeHaSensors(): Promise<ConnectorReport> {
  return guard('ha-sensors', 'Home sensors', 'Home', 'service', async () => {
    const { db } = await import('$lib/db');
    const { homeAssistantConfig } = await import('$lib/db/schema');
    const { eq } = await import('drizzle-orm');
    const [cfg] = await db
      .select()
      .from(homeAssistantConfig)
      .where(eq(homeAssistantConfig.id, 'default'))
      .limit(1);
    if (!cfg?.token) {
      return { status: 'unconfigured' as ConnectorStatus, detail: 'Home Assistant not configured', live: false };
    }

    const res = await fetchWithTimeout(`${cfg.url.replace(/\/$/, '')}/api/states`, {
      headers: { Authorization: `Bearer ${cfg.token}` },
    });
    if (!res.ok) {
      return { status: 'broken' as ConnectorStatus, detail: `states API returned ${res.status}`, live: true };
    }
    const states = (await res.json()) as Array<{ entity_id: string; state: string; attributes?: Record<string, unknown> }>;
    const measuring = states.filter((s) => {
      const dc = s.attributes?.device_class;
      return dc === 'temperature' || dc === 'humidity';
    });
    const dead = measuring.filter((s) => s.state === 'unavailable' || s.state === 'unknown');

    if (!measuring.length) {
      return { status: 'degraded' as ConnectorStatus, detail: 'no temperature/humidity sensors registered', live: true };
    }
    if (dead.length === measuring.length) {
      return {
        status: 'broken' as ConnectorStatus,
        detail: `all ${measuring.length} temperature/humidity sensors are unavailable`,
        live: true,
        fixHint: 'The sensor integration is down in Home Assistant',
      };
    }
    if (dead.length) {
      return {
        status: 'degraded' as ConnectorStatus,
        detail: `${measuring.length - dead.length} of ${measuring.length} reporting · dead: ${dead.map((d) => d.entity_id).join(', ')}`,
        live: true,
        fixHint: 'Re-pair or remove the dead sensors in Home Assistant',
      };
    }
    return { status: 'ok' as ConnectorStatus, detail: `${measuring.length} sensors reporting`, live: true };
  });
}


// ---------------------------------------------------------------------------
// Whoop — getValidToken performs a real refresh when expired.
//
// A valid token is NOT the same as a working sync, and conflating the two is
// how historical activity sat broken for five weeks while this page said "ok": the refresh
// kept succeeding and every fetch came back 403. historical activity has since been removed
// entirely, but the lesson is Whoop's now — so the token check is only the first
// half, and the second asks the sync-state row whether the last run actually
// landed, and how long ago the last one that did was.
// ---------------------------------------------------------------------------
async function probeOAuthHealth(service: 'whoop'): Promise<ConnectorReport> {
  const label = 'Whoop';
  const impact = 'No new sleep, recovery or strain — readiness and sleep balance go stale';

  return guard(service, label, 'Health', 'account', async () => {
    const { getWhoopStatus } = await import('$lib/server/health-service');
    const grant = await getWhoopStatus();
    // `getValidToken` says null both for "never connected" and for "a token is
    // stored but refreshing it failed". Reporting the second as `unconfigured`
    // meant a lapsed Whoop grant could never alert: it looked like an
    // integration nobody had set up. The reason is only in the service log
    // (tokens.ts is shared with SR-Health, so it is not widened here), so this
    // does not claim a refused grant — it is reported as an outage, which the
    // watcher confirms on a second check before telling anyone.
    if (!grant.valid && grant.connected) {
      return {
        status: 'broken' as ConnectorStatus,
        detail: 'a token is stored but refreshing it failed — see the service log for the provider\'s answer',
        live: true,
        impact,
        fixUrl: '/admin/connections#whoop',
        fixHint: `If this persists, reconnect ${label}`,
        actions: [
          { kind: 'link', target: `/api/health/${service}/connect`, label: 'Reconnect', primary: true },
        ],
      };
    }
    if (!grant.valid) {
      return {
        status: 'unconfigured' as ConnectorStatus,
        detail: 'not connected',
        live: false,
        impact,
        fixUrl: '/admin/connections#whoop',
        fixHint: `Connect ${label}`,
        actions: [
          { kind: 'link', target: `/api/health/${service}/connect`, label: 'Connect', primary: true },
        ],
      };
    }

    const { db } = await import('$lib/db');
    const { healthSyncState } = await import('$lib/db/schema');
    const { eq } = await import('drizzle-orm');
    const [state] = await db
      .select()
      .from(healthSyncState)
      .where(eq(healthSyncState.service, service))
      .limit(1);

    const lastOkAt = state?.lastSuccessfulSyncAt
      ? new Date(state.lastSuccessfulSyncAt * 1000).toISOString()
      : null;
    const okAge = state?.lastSuccessfulSyncAt
      ? Date.now() - state.lastSuccessfulSyncAt * 1000
      : null;
    const since = okAge === null ? 'never synced successfully' : `last good sync ${agoLabel(okAge)}`;

    const resync = {
      kind: 'submit' as const,
      target: 'resync',
      label: 'Resync now',
      busyLabel: 'Syncing…',
      primary: true,
    };
    const reconnect = {
      kind: 'link' as const,
      target: `/api/health/${service}/connect`,
      label: 'Reconnect',
    };

    if (state?.status === 'error') {
      const why = state.errorMessage ?? 'the last sync failed';

      // A provider can 403 every endpoint with
      //   {"resource":"Application","field":"Status","code":"Inactive"}
      // when the API *application* has been deactivated, which is a different
      // fault from a bad grant: the refresh endpoint keeps handing out fresh
      // tokens, and reconnecting can never fix it because there is nothing
      // wrong with the user's consent. Sending someone to "Reconnect" here is a
      // loop they cannot win, so it gets its own branch. historical activity did exactly
      // this before it was removed; Whoop could.
      const appInactive = /\bapplication\b/i.test(why) && /\binactive\b/i.test(why);
      if (appInactive) {
        const devSettings = 'https://developer.whoop.com/';
        return {
          status: 'broken' as ConnectorStatus,
          detail: `${label} has marked the API application inactive · ${since}`,
          live: true,
          lastOkAt,
          impact,
          fixUrl: devSettings,
          fixHint: `Reconnecting will not help — the token still refreshes, but every API call 403s because the application registration itself is inactive. Re-activate it in the ${label} developer settings.`,
          actions: [
            { kind: 'link', target: devSettings, label: `${label} API settings`, primary: true },
            { ...resync, primary: false },
          ],
        };
      }

      // A 401/403 from the API with a token that just refreshed cleanly means
      // the grant itself is the problem — re-consent, don't retry.
      const authish = /\b(401|403|unauthor|forbidden|invalid[_ ]grant|scope)\b/i.test(why);
      return {
        status: 'broken' as ConnectorStatus,
        detail: `${why} · ${since}`,
        live: true,
        lastOkAt,
        impact,
        fixUrl: '/admin/connections#whoop',
        fixHint: authish
          ? `The token refreshes but ${label} is rejecting it — reconnect to re-grant access`
          : `Token is valid; retry the sync and check the error above if it repeats`,
        actions: authish
          ? [{ ...reconnect, primary: true }, { ...resync, primary: false }]
          : [resync, reconnect],
      };
    }

    if (okAge !== null && okAge > 3 * 24 * 3600 * 1000) {
      return {
        status: 'degraded' as ConnectorStatus,
        detail: `token valid but ${since}`,
        live: true,
        lastOkAt,
        impact,
        fixUrl: '/admin/connections#whoop',
        fixHint: 'Nothing has landed for a few days — run a sync to see whether it still works',
        actions: [resync, reconnect],
      };
    }

    return {
      status: 'ok' as ConnectorStatus,
      detail: `token valid (refreshed if needed) · ${since}`,
      live: true,
      lastOkAt,
      impact,
      fixUrl: '/admin/connections#whoop',
      actions: [{ ...resync, primary: false }, reconnect],
    };
  });
}

// ---------------------------------------------------------------------------
// Apple Health — freshness of the table data actually lands in. Deliberately
// NOT health_sync_state: that row is written by the pull-sync job and stays
// months stale while data keeps arriving (now from the SR iPhone app), so it
// would report a false alarm.
// ---------------------------------------------------------------------------
async function probeAppleHealth(): Promise<ConnectorReport> {
  return guard('apple-health', 'Apple Health', 'Health', 'account', async () => {
    const { db } = await import('$lib/db');
    const { appleHealthMetrics } = await import('$lib/db/schema');
    const { sql } = await import('drizzle-orm');
    const [row] = await db
      .select({ latest: sql<number | null>`max(${appleHealthMetrics.date})` })
      .from(appleHealthMetrics);

    if (!row?.latest) {
      return {
        status: 'unconfigured' as ConnectorStatus,
        detail: 'no metrics recorded',
        live: false,
        fixHint: 'Check the SR iPhone app: Settings → Apple Health shows its queue and any categories needing permission',
      };
    }
    const ageMs = Date.now() - row.latest * 1000;
    const detail = `latest metric ${agoLabel(ageMs)}`;
    const lastOkAt = new Date(row.latest * 1000).toISOString();
    const impact = 'The heartbeat on the landing page, steps and HRV all freeze';
    if (ageMs > 48 * 3600 * 1000) {
      return {
        status: 'broken' as ConnectorStatus,
        detail,
        live: false,
        lastOkAt,
        impact,
        fixHint: 'Nothing has landed from the SR iPhone app — open it to sync',
      };
    }
    if (ageMs > 12 * 3600 * 1000)
      return { status: 'degraded' as ConnectorStatus, detail, live: false, lastOkAt, impact };
    return { status: 'ok' as ConnectorStatus, detail, live: false, lastOkAt, impact };
  });
}

// ---------------------------------------------------------------------------
// Integration credentials (Apple Calendar today, anything node-builder adds
// later). One row per connected account; an adapter with no rows is an
// integration the site can do but you never signed into, which is reported as
// unconfigured rather than broken.
// ---------------------------------------------------------------------------
async function probeIntegrationCredentials(): Promise<ConnectorReport[]> {
  const { listIntegrationAdapters } = await import('$lib/integrations/registry');
  const { db } = await import('$lib/db');
  const { integrationCredentials } = await import('$lib/db/schema');

  const adapters = listIntegrationAdapters();
  if (!adapters.length) return [];
  const rows = await db.select().from(integrationCredentials);

  const pretty = (t: string) => t.replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

  const out: ConnectorReport[] = [];
  for (const adapter of adapters) {
    const type = adapter.integrationType;
    const mine = rows.filter((r) => r.integrationType === type);

    if (!mine.length) {
      out.push(
        await guard(`integration:${type}`, pretty(type), 'Calendar & files', 'account', async () => ({
          status: 'unconfigured' as ConnectorStatus,
          detail: 'available, but no account connected',
          live: false,
          impact: `Any workflow node using ${pretty(type)} will fail at run time`,
          fixUrl: '/admin/connections/credentials',
          fixHint: 'Connect an account',
          actions: [
            { kind: 'link', target: '/admin/connections/credentials', label: 'Connect', primary: true },
          ],
        })),
      );
      continue;
    }

    for (const cred of mine) {
      out.push(
        await guard(
          `integration:${type}:${cred.id}`,
          `${pretty(type)} · ${cred.label}`,
          'Calendar & files',
          'account',
          async () => {
            // Deliberately NOT a live CalDAV call on every page load — the test
            // is one click away and writes its result back to the row, so this
            // reports the last real answer and says so.
            const lastOkAt = cred.lastTestStatus === 'ok' && cred.lastTestedAt
              ? cred.lastTestedAt.toISOString()
              : null;
            const impact = `Any workflow node using ${pretty(type)} will fail at run time`;
            const test = {
              kind: 'submit' as const,
              target: 'testIntegration',
              label: 'Test now',
              busyLabel: 'Testing…',
              primary: true,
            };

            if (cred.lastTestStatus === 'failed') {
              return {
                status: 'broken' as ConnectorStatus,
                detail: cred.lastTestError ?? 'last test failed',
                live: false,
                lastOkAt,
                impact,
                fixUrl: `/admin/connections/credentials?replace=${cred.id}`,
                fixHint:
                  type === 'apple-calendar'
                    ? 'App-specific passwords are revoked when you change your Apple ID password — generate a new one'
                    : 'Re-enter the credential',
                actions: [
                  test,
                  { kind: 'link', target: `/admin/connections/credentials?replace=${cred.id}`, label: 'Re-enter' },
                ],
              };
            }
            if (!cred.lastTestedAt) {
              return {
                status: 'degraded' as ConnectorStatus,
                detail: 'connected but never tested',
                live: false,
                lastOkAt,
                impact,
                fixUrl: '/admin/connections/credentials',
                fixHint: 'Run a test so this row means something',
                actions: [test],
              };
            }
            return {
              status: 'ok' as ConnectorStatus,
              detail: `last tested ${agoLabel(Date.now() - cred.lastTestedAt.getTime())} — passed`,
              live: false,
              lastOkAt,
              impact,
              fixUrl: '/admin/connections/credentials',
              actions: [{ ...test, primary: false }],
            };
          },
        ),
      );
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// OAuth accounts jkai set up for itself (TrueLayer, PayPal). These trade stored
// credentials for a short-lived access token on every call.
//
// This probe reads stored state ONLY. Forcing an exchange here would be
// actively harmful: TrueLayer rotates its refresh token on every use, so a
// dashboard that refreshed on load would churn the credential on every page
// view — and any write that failed midway would brick the connection. The
// exchange happens on the explicit "Test token exchange" button instead.
// ---------------------------------------------------------------------------
async function probeOAuthSecrets(): Promise<ConnectorReport[]> {
  const { OAUTH_PROVIDERS } = await import('$lib/secrets/oauth-refresh');
  const { db } = await import('$lib/db');
  const { apiSecrets } = await import('$lib/db/schema');

  const rows = await db.select().from(apiSecrets);
  const providers = Object.entries(OAUTH_PROVIDERS) as Array<
    [string, (typeof OAUTH_PROVIDERS)[keyof typeof OAUTH_PROVIDERS]]
  >;

  return Promise.all(
    providers.map(([provider, spec]) =>
      guard(`oauth:${provider}`, spec.label.replace(/ access token.*$/, ''), 'Set up by jkai', 'account', async () => {
        const vault = rows.find((r) => r.handle === spec.vaultHandle);
        const ref = rows.find((r) => r.handle === provider);
        const impact = `Workflows calling ${spec.dataHost} lose their access token`;
        const test = {
          kind: 'submit' as const,
          target: 'testOauthSecret',
          label: 'Test token exchange',
          busyLabel: 'Exchanging…',
          primary: true,
        };

        if (!vault) {
          return {
            status: 'unconfigured' as ConnectorStatus,
            detail: `no "${spec.vaultHandle}" credential stored`,
            live: false,
            impact,
            fixUrl: '/admin/connections/credentials',
            fixHint: `Add the vault secret bound to ${spec.tokenHost}`,
          };
        }
        // The ref row is what nodes actually reference; the vault row alone
        // resolves at build time and then fails at run time.
        if (!ref) {
          return {
            status: 'broken' as ConnectorStatus,
            detail: `credentials stored, but no "${provider}" reference row — nodes have nothing to point at`,
            live: false,
            impact,
            fixUrl: '/admin/connections/credentials',
            fixHint: `Add the ref-source row for "${provider}" bound to ${spec.dataHost}`,
            actions: [{ kind: 'link', target: '/admin/connections/credentials', label: 'Open registry', primary: true }],
          };
        }

        const used = ref.lastUsedAt ?? vault.lastUsedAt;
        const detail = used
          ? `credentials stored · last used ${agoLabel(Date.now() - used.getTime())}`
          : 'credentials stored · never used';
        return {
          status: 'ok' as ConnectorStatus,
          detail,
          live: false,
          lastOkAt: used?.toISOString() ?? null,
          impact,
          fixUrl: '/admin/connections/credentials',
          actions: [test],
        };
      }),
    ),
  );
}

// ---------------------------------------------------------------------------
// OpenRouter — the single point of failure for every LLM call on the site.
// ---------------------------------------------------------------------------
async function probeOpenRouter(): Promise<ConnectorReport> {
  return guard('openrouter', 'OpenRouter (all LLM)', 'AI', 'service', async () => {
    // Through getOpenRouterKey, not loadKeys: the key normally lives in the
    // `openrouter.api_key` app setting, and reading only keys.json/env made
    // this probe report a total LLM outage on a site whose chat was fine.
    const { getOpenRouterKey } = await import('$lib/llm/keys');
    const key = await getOpenRouterKey();
    if (!key) {
      return {
        status: 'broken' as ConnectorStatus,
        detail: 'no API key — every LLM call on the site will fail',
        live: false,
        fixHint: 'Set the key at /admin/ai/models',
      };
    }
    const res = await fetchWithTimeout('https://openrouter.ai/api/v1/credits', {
      headers: { Authorization: `Bearer ${key}` },
    });
    if (!res.ok) {
      return {
        status: 'broken' as ConnectorStatus,
        detail: `credits endpoint returned ${res.status} ${res.statusText}`,
        live: true,
        fixHint: res.status === 401 ? 'The key is rejected — rotate it' : 'Check the OpenRouter account',
      };
    }
    const body = (await res.json()) as { data?: { total_credits?: number; total_usage?: number } };
    const remaining = (body.data?.total_credits ?? 0) - (body.data?.total_usage ?? 0);
    const detail = `key valid — $${remaining.toFixed(2)} credit remaining`;
    if (remaining <= 1) {
      return {
        status: 'broken' as ConnectorStatus,
        detail: `${detail} — LLM calls will start failing`,
        live: true,
        fixHint: 'Top up OpenRouter',
      };
    }
    if (remaining < 5) return { status: 'degraded' as ConnectorStatus, detail, live: true };
    return { status: 'ok' as ConnectorStatus, detail, live: true };
  });
}

// ---------------------------------------------------------------------------
// WhatsApp — the delivery channel for the briefing and every alert, including
// the alert that would tell you this is down.
// ---------------------------------------------------------------------------
const WHATSAPP_FIX_PAGE = '/whatsapp/connection';
/** `Reconnect` only when there is something to reconnect — a primary button on
 *  a healthy row trains you to ignore the primary button. */
function whatsappActions(broken: boolean): ConnectorReport['actions'] {
  return [
    {
      kind: 'link',
      target: WHATSAPP_FIX_PAGE,
      label: broken ? 'Reconnect' : 'Bridge panel',
      primary: broken,
    },
  ];
}

async function probeWhatsApp(): Promise<ConnectorReport> {
  return guard('whatsapp', 'WhatsApp', 'Messaging', 'service', async () => {
    const bridge = whatsappBridgeUrl();
    if (!bridge) {
      return {
        status: 'unconfigured' as ConnectorStatus,
        detail: 'WHATSAPP_BRIDGE_URL not set — sends run through the in-process client',
        live: false,
        // Pairing lives here: the page polls the worker's /qr. Before the
        // session moved onto the worker there was nowhere on the site to scan
        // a QR, which is fine until the day you need to.
        fixUrl: '/whatsapp/connection',
      };
    }
    const base = bridge.replace(/\/+$/, '').replace(/\/send$/, '');
    const res = await fetchWithTimeout(`${base}/health`).catch(() => null);

    // Ask the process that owns the session, and nothing else.
    //
    // This used to fall back to `rWhatsAppStatus()` on homeserv and render
    // The old diagnosis — "Session is paired, but the gateway is failed"
    // — with the hint "Restart the bridge from the WhatsApp panel". The session
    // has not lived there since 2026-08-24; it belongs to
    // packages/jkai-wa-worker on the VPS. So on the one page you open during an
    // outage, this pointed at a gateway with no bearing on the fault, and the
    // restart it recommended has never fixed a logged-out session anyway.
    const IMPACT = 'Alerts, the morning briefing and every WhatsApp reply are undeliverable.';
    if (!res || !res.ok) {
      return {
        status: 'broken' as ConnectorStatus,
        detail: `WhatsApp worker ${base} unreachable${res ? ` (${res.status})` : ''} — nothing owns the session`,
        live: true,
        impact: IMPACT,
        fixHint: 'The worker process is down — check jkai-wa-worker on the VPS',
        actions: whatsappActions(true),
        fixUrl: WHATSAPP_FIX_PAGE,
      };
    }

    // A reachable worker still answers 200 while logged out, so `res.ok` alone
    // was reporting a dead session as healthy. The state is in the body.
    const health = (await res.json().catch(() => null)) as
      | { status?: string; connectedNumber?: string | null }
      | null;
    const waStatus = health?.status ?? 'unknown';
    if (waStatus !== 'connected') {
      const needsScan = waStatus === 'qr_pending' || waStatus === 'disconnected';
      return {
        status: (waStatus === 'connecting' ? 'degraded' : 'broken') as ConnectorStatus,
        detail: `WhatsApp worker is reachable but the session is ${waStatus}`,
        live: true,
        impact: IMPACT,
        fixHint: needsScan
          ? 'Scan a QR to re-link the account — a restart will not fix this'
          : 'The worker is still connecting; give it a moment before re-pairing',
        actions: whatsappActions(needsScan),
        fixUrl: WHATSAPP_FIX_PAGE,
      };
    }
    return {
      status: 'ok' as ConnectorStatus,
      // Deliberately not naming `connectedNumber` — the account number does not
      // belong in a rendered string, even an admin-only one.
      detail: `worker ${base} connected`,
      live: true,
      actions: whatsappActions(false),
      fixUrl: WHATSAPP_FIX_PAGE,
    };
  });
}

// ---------------------------------------------------------------------------
// Tavily — presence only. A live search costs money on every dashboard load.
// ---------------------------------------------------------------------------
async function probeTavily(): Promise<ConnectorReport> {
  return guard('tavily', 'Tavily (research)', 'AI', 'service', async () => {
    const { loadKeys } = await import('$lib/llm/keys');
    const key = loadKeys().tavilyApiKey;
    return key
      ? { status: 'ok' as ConnectorStatus, detail: 'key present (not test-searched — searches are billed)', live: false }
      : {
          status: 'broken' as ConnectorStatus,
          detail: 'no key — research returns 0 sources and reports "complete"',
          live: false,
          fixHint: 'Set TAVILY_API_KEY in .env (keys.json is not backed up)',
        };
  });
}

// ---------------------------------------------------------------------------
// Brave Search — presence only, like Tavily. Optional: without it the search
// balancer sends every search to Tavily, so a missing key is absent, not broken.
// ---------------------------------------------------------------------------
async function probeBrave(): Promise<ConnectorReport> {
  return guard('brave', 'Brave Search (web search)', 'AI', 'service', async () => {
    const { getBraveApiKey } = await import('$lib/deepdive/brave');
    const key = await getBraveApiKey();
    return key
      ? { status: 'ok' as ConnectorStatus, detail: 'key present (not test-searched — searches use the allowance)', live: false }
      : {
          status: 'unconfigured' as ConnectorStatus,
          detail: 'no key — every search goes to Tavily alone',
          live: false,
          fixHint: 'Save a Brave Search key on Admin, Connections, Keys',
        };
  });
}

/** Probe everything, concurrently. Never throws. */
async function probeElevenLabs(): Promise<ConnectorReport> {
  return guard('elevenlabs', 'ElevenLabs (spoken audio)', 'AI', 'service', async () => {
    const { getElevenLabsKey } = await import('$lib/jkai/media/elevenlabs-key');
    const key = await getElevenLabsKey();
    const impact = 'jkai cannot make spoken audio';
    const fix = { fixUrl: '/admin/connections/credentials', fixHint: 'Save an ElevenLabs key on Admin, Connections, Keys' };
    if (!key) return { status: 'unconfigured' as ConnectorStatus, detail: 'no key, so no spoken audio', live: false, impact, ...fix };
    const res = await fetch('https://api.elevenlabs.io/v1/user/subscription', {
      headers: { 'xi-api-key': key },
      signal: AbortSignal.timeout(8000),
    });
    const text = await res.text();
    if (res.ok) {
      const s = JSON.parse(text) as { character_count?: number; character_limit?: number };
      const left = s.character_limit != null && s.character_count != null ? s.character_limit - s.character_count : null;
      return {
        status: (left != null && left <= 0 ? 'degraded' : 'ok') as ConnectorStatus,
        detail: left == null ? 'key accepted' : `key accepted, ${Math.max(0, left).toLocaleString('en-GB')} characters left this month`,
        live: true,
        impact,
      };
    }
    // A key limited to speech may not read the account. It is still a good key.
    if (/missing_permissions/.test(text)) {
      return { status: 'ok' as ConnectorStatus, detail: 'key accepted (limited to certain features, so the allowance cannot be read)', live: true, impact };
    }
    return { status: 'broken' as ConnectorStatus, detail: `ElevenLabs answered ${res.status}`, live: true, impact, ...fix };
  });
}

/**
 * Google Calendar and Google Drive ride on the Gmail account's sign-in, but
 * each API has its own switch in the Google Cloud project. Off, every call is a
 * 403 whatever the sign-in allows, and nothing here said so.
 */
async function probeGoogleApis(): Promise<ConnectorReport[]> {
  const { db } = await import('$lib/db');
  const { gmailAccounts } = await import('$lib/db/schema');
  const [acc] = await db.select().from(gmailAccounts).where(ownerGmailWhere()).limit(1);
  if (!acc) return [];
  const apis = [
    { key: 'google-calendar', label: 'Google Calendar', url: 'https://www.googleapis.com/calendar/v3/users/me/calendarList?maxResults=1' },
    { key: 'google-drive', label: 'Google Drive', url: 'https://www.googleapis.com/drive/v3/about?fields=kind' },
  ];
  return Promise.all(
    apis.map((api) =>
      guard(api.key, api.label, 'Calendar & files', 'service', async () => {
        const { gmailService } = await import('$lib/integrations/gmail/service');
        const client = await gmailService.getAuthenticatedClient(acc);
        const { token } = await client.getAccessToken();
        const res = await fetch(api.url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) });
        const impact = `Workflow steps that use ${api.label} fail`;
        if (res.ok) return { status: 'ok' as ConnectorStatus, detail: 'answering', live: true, impact };
        const text = await res.text();
        if (/accessNotConfigured|SERVICE_DISABLED/.test(text)) {
          return {
            status: 'unconfigured' as ConnectorStatus,
            detail: 'switched off in the Google Cloud project',
            live: true,
            impact,
            fixUrl: 'https://console.cloud.google.com/apis/library',
            fixHint: `Enable the ${api.label} API in the project the site signs in with`,
          };
        }
        return {
          status: 'broken' as ConnectorStatus,
          detail: `Google answered ${res.status}`,
          live: true,
          impact,
          fixUrl: '/api/gmail/connect',
          fixHint: 'Reconnect the Google account and allow this permission',
        };
      }),
    ),
  );
}

export async function probeAll(): Promise<ConnectorReport[]> {
  const [gmail, googleApis, integrations, oauthSecrets, ...rest] = await Promise.all([
    probeGmail(),
    probeGoogleApis(),
    probeIntegrationCredentials(),
    probeOAuthSecrets(),
    probeHomeAssistant(),
    probeHaSensors(),
    probeOAuthHealth('whoop'),
    probeAppleHealth(),
    probeOpenRouter(),
    probeWhatsApp(),
    probeTavily(),
    probeBrave(),
    probeElevenLabs(),
  ]);
  return [...gmail, ...googleApis, ...integrations, ...oauthSecrets, ...(rest as ConnectorReport[])];
}
