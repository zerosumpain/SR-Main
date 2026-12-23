/**
 * Everything the admin pages and the model pickers say about OpenCode Go. One
 * description, so the two never disagree about whether it can be picked.
 */
import {
  OPENCODE_GO_MODELS,
  toOpencodeGoModelId,
  type OpencodeGoEffort,
} from '$lib/constants/opencode-go';
import { OPENCODE_LAST_REFUSAL_SETTING, type OpencodeGoRefusal } from '$lib/llm/opencode-go';
import type { OpencodeGoUsageView } from '$lib/llm/opencode-go-meter';
import { getOpencodeGoUsage } from './opencode-go-usage';
import { getSetting } from './settings';

export interface OpencodeGoRow {
  /** Carries the provider prefix: this is what a picker saves. */
  id: string;
  name: string;
  description: string;
  contextLength: number;
  image: boolean;
  efforts: readonly OpencodeGoEffort[];
}

export interface OpencodeGoStatus {
  /** A key is saved, so the models can be offered. */
  configured: boolean;
  usage: OpencodeGoUsageView | null;
  problem: string | null;
  /** The newest call OpenCode turned away, if that was in the last day. */
  refusal: OpencodeGoRefusal | null;
  rows: OpencodeGoRow[];
}

const DAY_MS = 86_400_000;

export async function describeOpencodeGo(opts: { fresh?: boolean } = {}): Promise<OpencodeGoStatus> {
  const [reading, refusal] = await Promise.all([
    getOpencodeGoUsage(opts),
    getSetting<OpencodeGoRefusal>(OPENCODE_LAST_REFUSAL_SETTING).catch(() => null),
  ]);
  return {
    configured: reading.configured,
    usage: reading.usage,
    problem: reading.problem,
    refusal: refusal && Date.now() - Date.parse(refusal.at) < DAY_MS ? refusal : null,
    rows: OPENCODE_GO_MODELS.map((m) => ({
      id: toOpencodeGoModelId(m.slug),
      name: m.name,
      description: m.blurb,
      contextLength: m.contextLength,
      image: m.image,
      efforts: m.efforts,
    })),
  };
}
