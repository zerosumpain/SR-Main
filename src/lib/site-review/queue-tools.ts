// src/lib/site-review/queue-tools.ts
//
// Asking for a change to any of John's apps from a chat: the `develop` toolset.
// One queue takes it, the same one the box on /releases/work fills, and Claude
// Code works through it. Beside the queue rather than in $lib/tools, which
// $lib/site-review already imports. Registered from src/hooks.server.ts.
//
// The names are from when chat commissioned builds of its own. jkai's own app
// (SR-Jkai-Core) asks `develop_quote` for the card it shows before
// `develop_commission`, by those names and in that shape: { card, refusal }.
//
// `develop_commission` stays on the commission lane: opened only by its own
// token AND a sealed owner principal, in a browser session or on a paired phone
// whose Face ID signature the route has checked. A session acts on what is
// written here, so nothing unattended may write it.
import { register } from '$lib/tools/registry-internal';
import type { ToolExecContext, ToolResult } from '$lib/tools/registry-internal';
import { refuseUnlessOwner } from '$lib/tools/tools/owner-only';
import { askCard, askProblem, askTitle, lineBehind } from './ask';
import { canStart } from '$lib/selfimprove/handoff';

const DESK = '/releases/work';
const words = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((c): c is string => typeof c === 'string' && !!c.trim()) : []);

const ASK_PARAMS = {
  outcome: { type: 'string', description: "What should change, in John's own words, plus any constraints or context. The first line is its title." },
  criteria: { type: 'array', items: { type: 'string' }, description: 'Optional: what it must do to be right, a line each.' },
  startNow: { type: 'boolean', description: 'True only when John says he wants it now. The worker then takes it within a minute, ahead of what nobody has started. It uses his Claude subscription.' },
};

/** The second wall behind `principalRefusal`: he is here, and it is him. */
function refuseUnlessPresent(ctx?: ToolExecContext): ToolResult | null {
  const p = ctx?.principal;
  if (p?.principalId === 'owner' && p.attended && (p.via === 'session' || (p.via === 'device' && ctx?.presenceVerified === true))) return null;
  return { success: false, error: 'Only from /jkai, in a browser or in the app with Face ID, where John can confirm it himself.' };
}

register({
  name: 'develop_quote',
  effect: 'read',
  description: 'The card John confirms before a change joins the Claude Code queue: what it is, which repository it looks like, and how many are ahead of it. Read-only.',
  parameters: { type: 'object', properties: ASK_PARAMS, required: [] },
  category: 'Develop',
  toolset: 'develop',
  surfaces: ['chat'],
  handler: async (args, ctx) => {
    const refused = refuseUnlessOwner('develop_quote', ctx);
    if (refused) return refused;
    const text = words(args.outcome);
    const { placeAnAsk } = await import('./queue.server');
    const { handoff, ahead } = await placeAnAsk(text);
    const start = args.startNow === true ? (canStart(handoff) ? 'now' : 'cannot') : undefined;
    return { success: true, data: { card: askCard({ text, repo: handoff.repo, ahead, criteria: list(args.criteria).length, start }), refusal: askProblem(text) } };
  },
});

register({
  name: 'develop_commission',
  effect: 'mutate',
  confirm: 'always',
  lane: 'commission',
  description:
    `Ask for a change to the Strange Ramblings site or any of John's apps: it joins the queue Claude Code works through, in the right repository, and stops at a pull request for him to test and merge on ${DESK}. John confirms a card first. ` +
    'Use for a change that needs code: a page, a route, a component, a schema change, a new node type, a bug fix. For a small app of one page, say so in the outcome: it goes to /projects/<name>/, private until he opens it. For a one-off page you can write yourself use publish_page; for a new tool try author_ephemeral_tool first. ' +
    'It waits for him to press Start unless he asked for it now (startNow), and a build takes from ten minutes to a couple of hours, so do not promise when. Only where John can approve the card himself: /jkai in a browser, or the iPhone app with Face ID. The same ask twice is one item.',
  parameters: { type: 'object', properties: ASK_PARAMS, required: ['outcome'] },
  category: 'Develop',
  toolset: 'develop',
  surfaces: ['chat'],
  handler: async (args, ctx) => {
    const refused = refuseUnlessOwner('develop_commission', ctx) ?? refuseUnlessPresent(ctx);
    if (refused) return refused;
    const { askFor } = await import('./queue.server');
    try {
      const res = await askFor({ text: words(args.outcome), criteria: list(args.criteria), from: 'in a chat with jkai', start: args.startNow === true });
      if (!res.ok) return { success: false, error: res.reason };
      return {
        success: true,
        data: {
          title: askTitle(res.title), repository: res.repo, href: DESK, already: res.already,
          started: res.started,
          note: res.started ? `Claude Code takes it within a minute, in ${res.repo}. The preview will be at ${DESK}.` : res.already ? `That is already in the queue, at ${DESK}.` : `In line for Claude Code in ${res.repo}, ${lineBehind(res.ahead)}. It will be at ${DESK} to test when its pull request is open.`,
        },
      };
    } catch (err) {
      return { success: false, error: (err instanceof Error ? err.message : 'It could not be saved.').slice(0, 300) };
    }
  },
});

register({
  name: 'develop_status',
  effect: 'read',
  description: `Where the changes John has said yes to have got to: waiting for Claude Code, being built, or ready for him to test, with the preview and pull request of each. The same list as ${DESK}. Read-only.`,
  parameters: { type: 'object', properties: {}, required: [] },
  category: 'Develop',
  toolset: 'develop',
  surfaces: ['chat'],
  handler: async (_args, ctx) => {
    const refused = refuseUnlessOwner('develop_status', ctx);
    if (refused) return refused;
    const [{ loadQueue }, { handoffLine }] = await Promise.all([import('./queue.server'), import('$lib/selfimprove/handoff')]);
    const items = await loadQueue();
    return {
      success: true,
      data: {
        href: DESK,
        items: items.map((i) => ({ title: i.title, repository: i.handoff.repo, state: i.handoff.state, step: i.handoff.approvedAt ? 'You said it is good' : handoffLine(i.handoff), previewUrl: i.handoff.link, prUrl: i.handoff.prUrl, note: i.handoff.note })),
      },
    };
  },
});
