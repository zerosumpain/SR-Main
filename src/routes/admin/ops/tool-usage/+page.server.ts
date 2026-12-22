import type { PageServerLoad } from './$types';
import { isShowcase } from '$lib/server/showcase';
import os from 'node:os';
import { clampDays } from '$lib/selfimprove/call-efficiency';
import { getToolAudit } from '$lib/server/tool-audit';
import { getToolErrorRates } from '$lib/server/tool-error-rates';
import { getTools } from '$lib/tools/registry';

export const load: PageServerLoad = async (event) => {
  const { url } = event;
  // Showcase ($lib/server/showcase): no host name, no raw error text (it quotes
  // arguments), and no hour-of-day profile (it is the owner's day).
  const showcase = await isShowcase(event);
  const days = clampDays(url.searchParams.get('days'));
  // Both sources are now `jkai_tool_traces` in this app's own Postgres: the
  // audit is the call ranking, the error rates carry the per-tool failure
  // detail. They are still reported apart because the error view keeps the last
  // message per tool, which the ranking has no room for.
  const [audit, errorRates] = await Promise.all([
    getToolAudit(days).catch(() => null),
    getToolErrorRates(days).catch(() => null),
  ]);

  // A tool can be registered twice (a hot reload does it); the page lists names.
  const registered = [...new Set(getTools().map((t) => t.name))];
  const registryCount = registered.length;

  // Cross-reference the site-tools registry: registered tools NOT called in the
  // window are dead-weight candidates. Trace names are already un-masked, so
  // one list covers both the raw and the resolved sub-tool names.
  let neverUsed: string[] = [];
  if (audit) {
    const called = new Set<string>(audit.tools.map((t) => t.tool));
    neverUsed = registered.filter((n) => !called.has(n)).sort();
  }

  return {
    audit: showcase && audit ? { ...audit, byHour: [] } : audit,
    errorRates:
      showcase && errorRates
        ? { ...errorRates, tools: errorRates.tools.map((t) => ({ ...t, lastError: null })) }
        : errorRates,
    days,
    hostname: showcase ? null : os.hostname(),
    registryCount,
    neverUsed,
  };
};
