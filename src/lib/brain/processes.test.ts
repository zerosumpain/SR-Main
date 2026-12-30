import { describe, expect, it } from 'vitest';
import { listHandlers } from '$lib/heartbeat/registry';
import { JOBS, PROCESSES, processOf, runsWhenHeld } from './processes';
import { STATIONS } from './types';

/** Jobs the catalogue names before they exist, and work that is not on the heartbeat. */
const NOT_ON_THE_HEARTBEAT = ['core:think', 'jkai:ambitions', 'jkai:plans', 'jkai-plans', 'research-steps', 'research-watch', 'site-things'];

describe('the catalogue of processes', () => {
  const placed = PROCESSES.flatMap((p) => p.jobs);
  const handlers = listHandlers().map((h) => h.name);

  it('places every registered job in exactly one process: a new job goes in processes.ts', () => {
    expect(handlers.filter((name) => placed.filter((j) => j === name).length !== 1)).toEqual([]);
  });

  it('gives every placed job words, and names no job that does not exist', () => {
    expect(placed.filter((j) => !JOBS[j])).toEqual([]);
    expect(Object.keys(JOBS).filter((j) => !processOf(j))).toEqual([]);
    expect(placed.filter((j) => !handlers.includes(j) && !NOT_ON_THE_HEARTBEAT.includes(j))).toEqual([]);
  });

  it('covers the six stations', () => {
    expect([...new Set(PROCESSES.map((p) => p.station))].sort()).toEqual([...STATIONS].sort());
  });

  it('holds thinking, never what keeps people safe or would lose data', () => {
    for (const name of ['household-live', 'daydream-observe', 'security-advisories', 'nightly-suite', 'daydream-bank', 'family-steps']) {
      expect(runsWhenHeld(name), name).toBe(true);
    }
    for (const name of ['daydream-think', 'daydream-mail', 'daydream-propose', 'daydream-improve', 'jkai-plans', 'research-steps', 'a-job-nobody-placed']) {
      expect(runsWhenHeld(name), name).toBe(false);
    }
  });
});
