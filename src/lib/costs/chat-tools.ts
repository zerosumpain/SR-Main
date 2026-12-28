// jkai reading what the models cost: the Costs page's ledger, summed.
import { register } from '$lib/tools/registry-internal';
import { refuseUnlessOwner } from '$lib/tools/tools/owner-only';

const PAGE = '/admin/ops/costs';

register({
  name: 'model_costs',
  description:
    'What running the site\'s AI models has cost, in US dollars: the total, which work spent it, which models, each day, and the prepaid credit left. For the running costs of jkai and the site, never John\'s own money (that is spend_ledger). Calls with no price are subscription models, counted and not in the total.',
  parameters: {
    type: 'object',
    properties: { days: { type: 'number', minimum: 1, maximum: 90, description: 'How far back. 1 is today so far. Default 7.' } },
    required: [],
  },
  category: 'Site',
  toolset: 'estate',
  effect: 'read',
  surfaces: ['chat', 'app'],
  handler: async (args, ctx) => {
    const refused = refuseUnlessOwner('model_costs', ctx);
    if (refused) return refused;
    const asked = Math.trunc(Number(args.days) || 0);
    const days = asked >= 1 ? Math.min(90, asked) : 7;
    try {
      const [{ costSummary }, { getOpenRouterCredits }] = await Promise.all([import('./summary.server'), import('$lib/server/models/openrouter-credits')]);
      const [summary, credits] = await Promise.all([costSummary(days), getOpenRouterCredits().catch(() => null)]);
      return { success: true, data: { ...summary, currency: 'USD', openRouterCredit: credits, url: PAGE } };
    } catch (err) {
      return { success: false, error: `model_costs could not be read: ${err instanceof Error ? err.message : String(err)}`.slice(0, 300) };
    }
  },
});
