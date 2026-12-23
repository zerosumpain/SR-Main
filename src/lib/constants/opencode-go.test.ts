import { describe, expect, it } from 'vitest';
import {
  OPENCODE_GO_MODELS,
  clampOpencodeGoEffort,
  isOpencodeGoPeak,
  opencodeGoListValue,
  opencodeGoTwin,
  toOpencodeGoModelId,
  withoutOpencodeGo,
} from './opencode-go';
import { coerceModelContext, isReasoningModel } from './default-models';
import { thinkingLevelsFor, thinkingRequestParams } from '$lib/models/thinking';

const FLASH = 'opencode-go/deepseek-v4.1-flash';
const PRO = 'opencode-go/deepseek-v4-pro';

describe('OpenCode Go ids', () => {
  it('recovers the provider from the prefix, whatever provider was stored', () => {
    const go = { provider: 'opencode-go', modelId: FLASH };
    expect(coerceModelContext({ modelId: FLASH })).toEqual(go);
    expect(coerceModelContext({ provider: 'openrouter', modelId: FLASH })).toEqual(go);
    expect(coerceModelContext({ provider: 'opencode-go', modelId: 'deepseek-v4.1-flash' })).toEqual(go);
    expect(coerceModelContext({ modelId: 'deepseek/deepseek-v4-pro' }).provider).toBe('openrouter');
  });

  it('names an OpenRouter twin for every model, and for one that is no longer listed', () => {
    for (const m of OPENCODE_GO_MODELS) expect(opencodeGoTwin(toOpencodeGoModelId(m.slug))).toBe(m.twin);
    expect(opencodeGoTwin('opencode-go/retired')).toBe('deepseek/deepseek-v4.1-flash-1214');
    expect(opencodeGoTwin('z-ai/glm-5.2')).toBe('z-ai/glm-5.2');
    expect(withoutOpencodeGo({ provider: 'opencode-go', modelId: PRO })).toEqual({
      provider: 'openrouter',
      modelId: 'deepseek/deepseek-v4-pro',
    });
    const codex = { provider: 'codex' as const, modelId: 'codex/gpt-6-sol' };
    expect(withoutOpencodeGo(codex)).toBe(codex);
  });

  it('gets the reasoning headroom under the bare slug the API is sent', () => {
    for (const m of OPENCODE_GO_MODELS) expect(isReasoningModel(m.slug)).toBe(true);
  });
});

describe('thinking levels', () => {
  it('offers only the steps each model takes', () => {
    expect(thinkingLevelsFor('opencode-go', FLASH)).toEqual(['low', 'high', 'max']);
    expect(thinkingLevelsFor('opencode-go', PRO)).toEqual(['high', 'max']);
  });

  it('moves any other level to the nearest one, and never sends "off"', () => {
    const effort = (level: Parameters<typeof thinkingRequestParams>[1], id: string) =>
      thinkingRequestParams('opencode-go', level, id).reasoning_effort;
    expect(['off', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'].map((l) => effort(l as never, FLASH))).toEqual([
      'low', 'low', 'low', 'high', 'high', 'max', 'max',
    ]);
    expect(effort('off', PRO)).toBe('high');
    expect(thinkingRequestParams('opencode-go', null, FLASH)).toEqual({});
    expect(clampOpencodeGoEffort(PRO, 'low')).toBe('high');
  });
});

describe('list value', () => {
  it('prices cached input apart from the rest, and doubles in peak hours', () => {
    const tokens = { tokensIn: 1_000_000, cacheRead: 400_000, tokensOut: 100_000 };
    // 600k at $0.15, 400k at $0.003, 100k at $0.60, all per million.
    expect(opencodeGoListValue(FLASH, tokens, false)).toBeCloseTo(0.09 + 0.0012 + 0.06, 10);
    expect(opencodeGoListValue('deepseek-v4.1-flash', tokens, true)).toBeCloseTo(2 * 0.1512, 10);
    expect(opencodeGoListValue('gpt-6-sol', tokens, false)).toBeNull();
  });

  it('knows the peak hours: weekdays, 01:00 to 04:00 and 06:00 to 10:00 UTC', () => {
    const at = (iso: string) => isOpencodeGoPeak(new Date(iso));
    expect(at('2026-12-23T01:00:00Z')).toBe(true);
    expect(at('2026-12-23T03:59:59Z')).toBe(true);
    expect(at('2026-12-23T04:00:00Z')).toBe(false);
    expect(at('2026-12-23T09:30:00Z')).toBe(true);
    expect(at('2026-12-23T10:00:00Z')).toBe(false);
    expect(at('2026-12-26T09:30:00Z')).toBe(false); // Saturday
  });
});
