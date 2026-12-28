import { describe, expect, it } from 'vitest';
import { answeredLine, betterStep, betterWords, heldLines, heldReason, wentOf } from './second-look';
import { parseRedTeam, redTeamPrompt } from './red-team';
import { isOnFeed } from './think/notes';
import { CHECK_TOOLS, PRIVATE_TOOLS, RESEARCH_TOOLS } from './think/tools';

describe('where a note goes after the second look', () => {
  const r = (verdict: 'holds' | 'wrong' | 'unclear', matters: 'yes' | 'no' | 'unsure' | null) => ({ verdict, matters });
  it('goes on only when it stands and it matters', () => {
    expect(wentOf(r('holds', 'yes'), false)).toBe('tell');
    expect(wentOf(r('holds', 'unsure'), false)).toBe('page');
    expect(wentOf(r('unclear', 'yes'), false)).toBe('page');
  });
  it('is not shown when it is wrong, or true and not worth it', () => {
    expect(wentOf(r('wrong', 'no'), false)).toBe('held');
    expect(wentOf(r('wrong', null), false)).toBe('held');
    expect(wentOf(r('holds', 'no'), false)).toBe('held');
  });
  it('does not lose a close date to a doubt, but a wrong note is still wrong', () => {
    expect(wentOf(r('unclear', 'unsure'), true)).toBe('tell');
    expect(wentOf(r('holds', 'no'), true)).toBe('page');
    expect(wentOf(r('wrong', 'unsure'), true)).toBe('held');
  });
  it('leaves him to judge one it calls wrong and says matters', () => {
    expect(wentOf(r('wrong', 'yes'), false)).toBe('page');
  });
  it('never hides a note because the check itself failed', () => {
    expect(wentOf(null, false)).toBe('page');
    expect(wentOf(null, true)).toBe('tell');
  });
  it('keeps a held note off every list', () => {
    expect(isOnFeed({ kind: 'think_efficiency', status: 'suppressed', suppressedReason: heldReason({ verdict: 'holds', reasoning: 'You booked it.' }) })).toBe(false);
  });
});

describe('its better words', () => {
  const better = { title: 'Your broadband can be £31 again', body: 'Tidewell gives new customers £31, and your contract ended on 4 October.' };
  it('are used when every figure was read', () => {
    expect(betterWords({ verdict: 'holds', better }, 'New customers £31.00. Contract ends 2026-10-04.')).toEqual(better);
  });
  it('are not when a figure was made up, or the note did not hold', () => {
    expect(betterWords({ verdict: 'holds', better }, 'Contract ends 2026-10-04.')).toBeNull();
    expect(betterWords({ verdict: 'unclear', better }, 'New customers £31.00. Contract ends 2026-10-04.')).toBeNull();
  });
});

describe('a step that would not do it', () => {
  const said = (step: string) => parseRedTeam(`{"verdict":"holds","matters":"yes","reasoning":"r","step":${step}}`)!;
  const read = 'Call 5 days or more before renewal. Renews 2027-01-09. Remind by 2027-01-04.';
  it('is replaced only by one resting on what was read', () => {
    expect(betterStep(said('{"fits":false,"instead":"Call Fernhill by 4 January 2027"}'), read)).toBe('Call Fernhill by 4 January 2027');
    expect(betterStep(said('{"fits":false,"instead":"Call and ask for £388"}'), read)).toBeNull();
  });
  it('is left alone unless it was plainly said not to fit', () => {
    expect(said('null').step).toBeNull();
    expect(said('{"fits":true}').step).toBeNull();
    expect(said('{"instead":"x"}').step).toBeNull();
  });
});

describe('what each side is told', () => {
  const note = { kind: 'think_efficiency', title: 'Study lights are on', body: 'All three have been on since this morning.', ownerNote: null, tools: [] };
  const base = { note, sources: [], lessons: [], rounds: 3, today: '2026-12-25' };
  it('asks what he would lose only before he has seen it', () => {
    const before = redTeamPrompt({ ...base, before: { next: 'Turn them off', press: null, answered: ['No: "Study spotlights are still on"'] } });
    expect(before).toMatch(/HE HAS NOT SEEN THIS NOTE/);
    expect(before).toContain('No: "Study spotlights are still on"');
    expect(before).toContain('"matters"');
    expect(redTeamPrompt(base)).not.toMatch(/HE HAS NOT SEEN|"matters"/);
  });
  it('says what his no was about', () => {
    expect(answeredLine({ title: 'A', feedback: 'not_useful', note: null })).toBe('No: "A"');
    expect(answeredLine({ title: 'A', feedback: 'not_useful', note: 'not_my_thing' })).toBe('No, fewer like this: "A"');
    expect(answeredLine({ title: 'A', feedback: 'useful', note: 'did it' })).toBe('Yes, and did it: "A"');
  });
  it('tells the writer why its notes were knocked down', () => {
    expect(heldLines([])).toEqual([]);
    expect(heldLines([{ title: 'A', reason: 'second_look: not worth it: You booked it.' }])[1]).toBe('  • "A": not worth it: You booked it.');
  });
  it('gives a whole email to the one that cannot act, and to nobody else', () => {
    expect(CHECK_TOOLS).toContain('whole_email');
    expect([...PRIVATE_TOOLS, ...RESEARCH_TOOLS]).not.toContain('whole_email');
  });
});
