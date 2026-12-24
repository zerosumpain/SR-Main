import { db } from '$lib/db';
import { customTools } from '$lib/db/schema';
import { desc } from 'drizzle-orm';
import { isShowcase } from '$lib/server/showcase';
import { fail } from '@sveltejs/kit';
import { getApprovalUiSettings, setApprovalUiSettings, type ApprovalUiSettings } from '$lib/server/models/settings';
import { getToolErrorRates } from '$lib/server/tool-error-rates';
import { readToolUsage } from './usage.server';
import type { Actions, PageServerLoad } from './$types';
import { getToolsetManifest } from '$lib/tools/registry';
import { listIntegrationsForPicker } from '$lib/apis/integrations';
import { listCatalogApis } from '$lib/tools/tools/apis';
import { listSecrets } from '$lib/secrets/registry';
import { invokeWorkflowRuntime } from '$lib/workflows-client/runtime-client';
import type { NodeCatalogueEntry } from '$lib/workflows-client/types';

// Workflow node primitives that are tied to specific site features or the
// owner's connected accounts — not general building blocks. Surfaced under
// the "Site tools" tab alongside the orchestrator-callable functions.
const SITE_NODE_FAMILIES: Array<{ family: string; description: string; types: string[] }> = [
  {
    family: 'Blog',
    description: 'Posts at /admin/content/blog.',
    types: ['blog', 'blog-list', 'blog-get', 'blog-create', 'blog-update'],
  },
  {
    family: 'JKAI',
    description: 'Orchestrator chat hub.',
    types: ['jkai'],
  },
  {
    family: 'Gmail',
    description: 'Connected Gmail accounts.',
    types: ['gmail-fetch', 'gmail-send', 'gmail-reply', 'gmail-label', 'gmail-search'],
  },
  {
    family: 'Vitals / Health',
    description: 'Personal HR / fitness data.',
    types: ['health-query'],
  },
  {
    family: 'Home Assistant',
    description: 'Local Home Assistant instance.',
    types: ['home-assistant'],
  },
  {
    family: 'Whoop',
    description: 'Whoop wearable data.',
    types: ['whoop'],
  },
  {
    family: 'WhatsApp',
    description: 'WhatsApp inbound/outbound.',
    types: ['whatsapp'],
  },
];

const SITE_NODE_TYPES = new Set(SITE_NODE_FAMILIES.flatMap((g) => g.types));

const RECENT_DAYS = 30;

/** The call may run for fifteen minutes by default, and Calls and Approvals do not need its answer. */
const CATALOGUE_WAIT_MS = 5_000;
async function nodeCatalogue(): Promise<NodeCatalogueEntry[]> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('SR-Workflows took too long')), CATALOGUE_WAIT_MS);
  });
  try {
    return await Promise.race([invokeWorkflowRuntime<NodeCatalogueEntry[]>({ action: 'node_catalogue' }), late]);
  } finally {
    clearTimeout(timer);
  }
}

function toRow(d: NodeCatalogueEntry) {
  return {
    type: d.type,
    label: d.label,
    category: d.category,
    description: d.description,
    llmDescription: d.llmDescription ?? null,
    inputs: d.inputs,
    outputs: d.outputs,
    configSchema: d.configSchema,
    defaultConfig: d.defaultConfig,
  };
}

/**
 * The APIs tab: saved operations, the catalogue, and the handles it can bind.
 * `listSecrets` returns no value, but it does ask each OAuth provider for a
 * token, so this is read only when the tab is open.
 */
async function apiRegister() {
  const [integrations, apis, secrets] = await Promise.all([
    listIntegrationsForPicker().catch(() => []),
    listCatalogApis().catch(() => []),
    listSecrets().catch(() => []),
  ]);
  return { integrations, apis, secrets };
}

export const load: PageServerLoad = async (event) => {
  // Showcase ($lib/server/showcase): no handler source (it can name internal
  // hosts and paths) and no author email.
  const showcase = await isShowcase(event);
  const tab = event.url.searchParams.get('tab');
  const customRows = await db
    .select({
      id: customTools.id,
      name: customTools.name,
      description: customTools.description,
      toolset: customTools.toolset,
      enabled: customTools.enabled,
      parameters: customTools.parameters,
      handlerCode: customTools.handlerCode,
      runCount: customTools.runCount,
      errorCount: customTools.errorCount,
      lastRunAt: customTools.lastRunAt,
      createdAt: customTools.createdAt,
      createdBy: customTools.createdBy,
    })
    .from(customTools)
    .orderBy(desc(customTools.createdAt));

  // Workflow primitives — what the canvas builder can drop on the graph. The
  // node registry belongs to SR-Workflows, so the list is its own: it omits
  // hidden and retired types. Unreachable means unavailable, never an empty
  // registry.
  let allDefs: NodeCatalogueEntry[] = [];
  let nodesUnavailable = false;
  try {
    allDefs = await nodeCatalogue();
  } catch {
    nodesUnavailable = true;
  }

  const primitives = allDefs
    .filter((d) => !SITE_NODE_TYPES.has(d.type))
    .map(toRow)
    .sort((a, b) => a.label.localeCompare(b.label));

  const byType = new Map(allDefs.map((d) => [d.type, d]));
  const siteNodeFamilies = SITE_NODE_FAMILIES.map((g) => ({
    family: g.family,
    description: g.description,
    nodes: g.types
      .map((t) => byType.get(t))
      .filter((d): d is NodeCatalogueEntry => Boolean(d))
      .map(toRow),
  })).filter((g) => g.nodes.length > 0);

  // Site tools — orchestrator-callable functions, grouped by toolset.
  const toolsets = getToolsetManifest().map((ts) => ({
    toolset: ts.toolset,
    description: ts.description,
    tools: ts.tools.map((t) => ({ name: t.name, description: t.description })),
  }));

  // Beside each function: how often jkai called it, and how often that failed.
  const recent = await getToolErrorRates(RECENT_DAYS).catch(() => null);

  return {
    // The tabs with an address of their own are read only while they are open.
    usage: tab === 'calls' ? await readToolUsage(event.url.searchParams.get('days'), showcase) : null,
    approvals: tab === 'approvals' ? await getApprovalUiSettings() : null,
    recent: recent && recent.totalCalls > 0
      ? { days: RECENT_DAYS, tools: Object.fromEntries(recent.tools.map((t) => [t.tool, { calls: t.calls, errors: t.errors }])) }
      : null,
    // Owner only: which key each service uses is not for a visitor, nor is the tab.
    owner: !showcase,
    register: !showcase && tab === 'apis' ? await apiRegister() : null,
    tools: showcase ? customRows.map((t) => ({ ...t, handlerCode: '', createdBy: t.createdBy?.includes('@') ? 'owner' : t.createdBy })) : customRows,
    primitives,
    siteNodeFamilies,
    nodesUnavailable,
    toolsets,
  };
};

const DEFAULTS = new Set<ApprovalUiSettings['defaultAction']>(['approve', 'approve_always', 'deny', 'none']);

export const actions: Actions = {
  saveApprovals: async ({ request }) => {
    const form = await request.formData();
    const defaultAction = String(form.get('defaultAction') ?? 'none') as ApprovalUiSettings['defaultAction'];
    const seconds = Number(form.get('autoSelectSeconds') ?? 20);

    if (!DEFAULTS.has(defaultAction)) return fail(400, { approvalsError: 'Pick one of the four answers.' });
    if (!Number.isFinite(seconds) || seconds < 3 || seconds > 600) {
      return fail(400, { approvalsError: 'The wait must be between 3 and 600 seconds.' });
    }

    await setApprovalUiSettings({ defaultAction, autoSelectMs: Math.round(seconds * 1000) });
    return { approvalsSaved: true };
  },
};
