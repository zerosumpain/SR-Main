import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deskInTime, type DeskData } from './desk';

const desk = { title: 'Nothing needs you.' } as DeskData;
const after = <T>(ms: number, v: T) => new Promise<T>((r) => setTimeout(r, ms, v));

describe('the desk never holds the page up', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('is there on first paint when it is quick', async () => {
    const got = deskInTime(after(50, desk), 200);
    await vi.advanceTimersByTimeAsync(60);
    expect(await got).toEqual({ first: desk, late: null });
  });

  it('answers at the limit and streams the rest in behind', async () => {
    const got = deskInTime(after(900, desk), 200);
    await vi.advanceTimersByTimeAsync(200);
    const { first, late } = await got;
    expect(first).toBeNull();
    await vi.advanceTimersByTimeAsync(800);
    expect(await late).toBe(desk);
  });

  it('gives up on a read that hangs, and never rejects on one that fails', async () => {
    const hung = deskInTime(new Promise<DeskData>(() => {}), 200, 1000);
    await vi.advanceTimersByTimeAsync(1300);
    expect(await (await hung).late).toBeNull();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const failed = await deskInTime(Promise.reject(new Error('no database')));
    expect(failed.first).toBeNull();
    expect(await failed.late).toBeNull();
  });
});
