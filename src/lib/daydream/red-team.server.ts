// src/lib/daydream/red-team.server.ts
//
// One sceptical pass over a note, after its sources were re-read. Rules and
// words in `red-team.ts`. The model is the "Daydream reviewer" workload
// (`resolveDaydreamReviewModel`), so it is changed in settings, not here.
//
// Read-only by construction: the toolbox holds look-ups only: the think
// loop's set, and the whole of an email, which the loop never gets because what
// a stranger wrote must not reach something that can act. The blast radius is one verdict on one note.

import { readMoves, type Moves } from '$lib/brain/serves';
import { getLLMClient } from '$lib/llm/client';
import { runToolLoop } from '$lib/llm/tool-loop';
import { resolveDaydreamReviewModel } from '$lib/server/models/workload-settings';
import { createToolbox } from './think/tools';
import { localDay } from './features/build';
import { DEFAULT_SUBJECT } from './types';
import { loadLessons } from './lessons.server';
import { enforceRules, parseRedTeam, redTeamPrompt, type BeforeHim, type NoteUnderCheck, type RedTeamReview } from './red-team';
import { stepOf, type Step } from './looks';

/** Tool rounds for the sceptic. Most money checks settle on the re-read plus
 *  one ledger look-up. */
export const RED_TEAM_ROUNDS = 3;

export interface RedTeamRun {
  review: RedTeamReview;
  /** False when it never gave a usable answer, and `review` only says so. */
  answered: boolean;
  /** What it said the note moves (`before.ambitions`). Null when it was not asked, or gave no answer. */
  moves?: Moves | null;
  /** Everything it had in front of it, for checking what it writes. */
  seen: string;
  tokens: { prompt: number; completion: number };
}

export async function runRedTeam(opts: {
  note: NoteUnderCheck;
  sources: Array<{ label: string; text: string }>;
  timeoutMs: number;
  now?: Date;
  /** Before he sees it (`second-look.server.ts`). */
  before?: BeforeHim;
  /** `research`: a note from a research cycle. It is checked with the web and nothing of his. */
  set?: 'check' | 'research';
  /** It judges from the sources alone. For a note written from a stranger's page (`news/`). */
  noTools?: boolean;
  onStep?: (step: Step) => void;
}): Promise<RedTeamRun> {
  const now = opts.now ?? new Date();
  const set = opts.set ?? 'check';
  const today = localDay(now);
  const toolbox = createToolbox({ set, now, day: today, subject: DEFAULT_SUBJECT });
  const [lessons, definitions, model] = await Promise.all([
    // Lessons quote his notes.
    set === 'research' ? [] : loadLessons(now).catch(() => []),
    opts.noTools ? [] : toolbox.definitions(),
    resolveDaydreamReviewModel(),
  ]);
  const { client, model: modelId } = await getLLMClient(model);
  const seen = opts.sources.map((s) => s.text);

  const loop = await runToolLoop({
    client,
    model: modelId,
    messages: [
      { role: 'system', content: redTeamPrompt({ note: opts.note, sources: opts.sources, lessons, rounds: opts.noTools ? 0 : RED_TEAM_ROUNDS, today, before: opts.before }) },
      { role: 'user', content: 'Try to prove the note wrong. Look if you need to, then answer with the JSON object.' },
    ],
    tools: definitions,
    maxRounds: opts.noTools ? 1 : RED_TEAM_ROUNDS,
    temperature: 0.2,
    maxTokens: 1800,
    activity: 'daydream-review',
    timeoutMs: opts.timeoutMs,
    forceFinal: { prompt: 'No more tools. Answer now with the JSON object only.', temperature: 0.1 },
    execute: async (call) => {
      // Offered none, so it may call none.
      if (opts.noTools) return 'No tools here. Answer with the JSON object.';
      const outcome = await toolbox.call(call.name, call.args);
      if (!outcome.failed) seen.push(outcome.content);
      opts.onStep?.(stepOf(call.name, call.args, outcome.failed));
      return outcome.content;
    },
  });

  const parsed = parseRedTeam(loop.reply);
  const base = parsed ?? {
    verdict: 'unclear' as const,
    claim: '',
    challenges: [],
    reasoning: 'The second look did not come back with a usable answer, so this note is neither confirmed nor ruled out.',
    lesson: null,
    matters: null,
    better: null,
  };
  const ruled = enforceRules(base, { note: opts.note, seen });
  return {
    review: { ...base, ...ruled, lesson: ruled.verdict === 'wrong' ? base.lesson : null, model: modelId, checkedAt: new Date().toISOString() },
    answered: parsed !== null,
    moves: opts.before?.ambitions?.length ? readMoves(loop.reply, opts.before.ambitions) : null,
    seen: seen.join('\n'),
    tokens: { ...loop.usage },
  };
}
