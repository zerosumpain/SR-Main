import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InkSender, POINT_GAP_MS, POST_POINTS, SEND_GAP_MS } from './sender';
import { MAX_POINTS, MAX_POST_POINTS, SECONDS } from '$lib/games/draw-guess';

type Body = { action: string; id?: number; points?: [number, number][]; since?: number };

function rig(answer: (b: Body, n: number) => Promise<number | null> | number | null = (_b, n) => n) {
  const sent: Body[] = [];
  const refused = vi.fn();
  const idle = vi.fn();
  const sender = new InkSender({
    send: async (b) => {
      sent.push(structuredClone(b) as Body);
      return answer(b as Body, sent.length);
    },
    retry: (e) => (e as Error).message === 'network',
    refused,
    idle,
  });
  return { sender, sent, refused, idle };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('InkSender', () => {
  it('sends the first point at once and the rest in batches while the finger is down', async () => {
    const { sender, sent } = rig();
    for (let i = 0; i < 100; i++) {
      sender.ink(1, 'black', 14, [[i, i]]);
      await vi.advanceTimersByTimeAsync(POINT_GAP_MS);
    }
    await vi.runAllTimersAsync();
    expect(sent[0].points).toEqual([[0, 0]]);
    expect(sent.flatMap((b) => b.points ?? [])).toHaveLength(100);
    // 2.4 s of drawing: live, and under the eight a second the app's lane refills at.
    expect(sent.length).toBeGreaterThan(10);
    expect(sent.length).toBeLessThanOrEqual(Math.ceil((100 * POINT_GAP_MS) / SEND_GAP_MS) + 1);
    expect(1000 / SEND_GAP_MS).toBeLessThan(8);
    expect(sent[2].since).toBe(2);
  });

  it('keeps ink that failed and sends it again, in order, before the undo that followed', async () => {
    let down = true;
    const { sender, sent, refused, idle } = rig((_b, n) => {
      if (down) throw new Error('network');
      return n;
    });
    sender.ink(1, 'black', 14, [[1, 1]]);
    sender.ink(1, 'black', 14, [[2, 2]]);
    sender.undo();
    await vi.advanceTimersByTimeAsync(2000);
    down = false;
    sent.length = 0;
    await vi.runAllTimersAsync();
    expect(sent.map((b) => b.action)).toEqual(['stroke', 'stroke', 'undo']);
    expect(refused).not.toHaveBeenCalled();
    expect(idle).toHaveBeenCalledTimes(1);
    expect(sender.isIdle).toBe(true);
  });

  it('drops a move refused for good and says so', async () => {
    const { sender, refused } = rig(() => {
      throw new Error('full');
    });
    sender.ink(1, 'black', 14, [[1, 1]]);
    await vi.runAllTimersAsync();
    expect(refused).toHaveBeenCalledTimes(1);
    expect(sender.isIdle).toBe(true);
  });

  it('keeps inside the rules: points a post, and points a whole drawing', async () => {
    expect(POST_POINTS).toBe(MAX_POST_POINTS);
    expect((Math.max(...SECONDS) * 1000) / POINT_GAP_MS).toBeLessThan(MAX_POINTS);
    const { sender, sent } = rig();
    sender.ink(1, 'black', 14, Array.from({ length: 700 }, (_, i) => [i, i] as [number, number]));
    await vi.runAllTimersAsync();
    expect(sent.map((b) => b.points!.length)).toEqual([300, 300, 100]);
  });

  it('ignores an answer to a turn that is over', async () => {
    let answer: (n: number) => void = () => {};
    const { sender, idle } = rig(() => new Promise<number>((r) => (answer = r)));
    sender.ink(1, 'black', 14, [[1, 1]]);
    sender.reset();
    answer(99);
    await vi.runAllTimersAsync();
    expect(sender.acked).toBe(0);
    expect(idle).not.toHaveBeenCalled();
  });
});
