import { describe, expect, it } from 'vitest';
import { neverInAPlan } from './serious';
import { PLAN_LATER, PLAN_READS, PLAN_TOOLS, applyVerdict, planTools, readSettle, type Checks } from './settle';

const PIANO = 'Play a whole piece on the piano without stopping by the summer, spending under £300';
const checks = (o: Partial<Checks> = {}): Checks => ({
  words: PIANO,
  under: {},
  his: { people: ['Ada Example'], named: ['Hill Street Music'] },
  series: ['steps'],
  cards: new Map([['C2', { tool: 'measure', text: 'Practised 4 times in the last 14 days.' }]]),
  pages: ['A stool with a back costs £45. https://example.org/stools'],
  told: [],
  tools: new Set(['wishlist_add']),
  ...o,
});
const read = (answer: unknown, o: Partial<Checks> = {}) => readSettle(answer, checks(o));
const LIST = { kind: 'act', title: 'Add it to your list', tool: 'wishlist_add', args: { ask: 'a stool' } };
const reasons = (v: ReturnType<typeof read>) => v.refused.map((r) => r.split(':')[0]);

describe('what settle says is checked field by field', () => {
  it('takes no rewritten sentence, and keeps the rest', () => {
    const v = read({ words: 'Learn the piano', now: 'You have played it half way through.' });
    expect(reasons(v)).toEqual(['words']);
    expect(v.now).toBe('You have played it half way through.');
    const out = applyVerdict({}, v, new Date(), () => 'q');
    expect(JSON.stringify(out.under)).not.toContain('Learn the piano');
  });

  it('keeps only findings that cite something read, with its figures', () => {
    const v = read({
      findings: [
        { text: 'You practised 4 times in the last 14 days.', from: 'C2' },
        { text: 'A stool with a back costs £45.', from: 'https://example.org/stools' },
        { text: 'Lessons are free on Sundays.' },
        { text: 'Lessons are free on Sundays, it says.', from: 'C9' },
        { text: 'A stool with a back costs £20.', from: 'https://example.org/stools' },
      ],
    });
    expect(v.findings).toEqual([
      { text: 'You practised 4 times in the last 14 days.', card: 'measure' },
      { text: 'A stool with a back costs £45.', href: 'https://example.org/stools' },
    ]);
  });

  it('refuses an outside question with anything of his in it', () => {
    for (const outside of [
      'What piece would Ada Example find easiest to learn first?',
      'Does Hill Street Music teach adults to play a whole piece?',
      'How can I learn to play a whole piece on the piano?',
      'My playing stops half way: how is a whole piano piece learnt?',
      'How do adults who sleep 312 minutes learn a piano piece?',
      'Which digital piano is best for under £900?',
    ]) {
      expect(read({ outside }).outside, outside).toBeUndefined();
    }
    expect(read({ outside: 'How do adult beginners learn to play a whole piano piece without stopping?' }).outside).toBeDefined();
  });

  it('lets a sum out only when it is the limit he gave', () => {
    expect(read({ outside: 'Which digital piano is best for under £300?' }).outside).toBe('Which digital piano is best for under £300?');
  });

  it('sends no figure at all for one measured by his own daily record', () => {
    const o = { words: 'Walk 9000 steps a day by the summer' };
    const outside = 'How do people build up to walking 9000 steps a day?';
    expect(read({ outside }, o).outside).toBe(outside);
    expect(read({ outside }, { ...o, under: { measure: { kind: 'series', words: 'Steps', series: 'steps' } } }).outside).toBeUndefined();
    expect(read({ outside, measure: { kind: 'series', words: 'Steps', series: 'steps' } }, o).outside).toBeUndefined();
  });

  it('takes no outside question when the names could not be read', () => {
    const v = read({ outside: 'How do adult beginners learn to play a whole piano piece?' }, { his: null });
    expect([v.outside, reasons(v)]).toEqual([undefined, ['outside']]);
  });

  it('never rewords a question he set himself', () => {
    expect(read({ outside: 'How do adult beginners learn a whole piano piece?' }, { under: { outsideHis: true, outside: 'Mine' } }).outside).toBeUndefined();
  });

  it('refuses a measure on a series the site does not read', () => {
    const v = read({ measure: { kind: 'series', words: 'Minutes practised', series: 'piano_minutes' }, now: 'Nothing has started yet.' });
    expect([v.measure, reasons(v), v.now]).toEqual([undefined, ['measure'], 'Nothing has started yet.']);
  });

  it('takes a target only when he gave the figure', () => {
    expect(read({ measure: { kind: 'money', words: 'Spent on it', target: 300 } }).measure?.target).toBe(300);
    expect(read({ measure: { kind: 'money', words: 'Spent on it', target: 500 } }).measure).toEqual({ kind: 'money', words: 'Spent on it' });
  });

  it('adds no limit he never gave', () => {
    expect(read({ limits: 'under £300' }).limits).toBe('under £300');
    expect(read({ limits: 'weekends only, with a private teacher' }).limits).toBeUndefined();
    expect(read({ limits: 'under £150' }).limits).toBeUndefined();
  });

  it('does not let a look drop the limits he gave', () => {
    const under = { limits: 'under £300; no lessons on Tuesday evenings', noted: ['No lessons on Tuesday evenings', 'Nothing electric'] };
    expect(read({ limits: 'nothing electric' }, { under }).limits).toBeUndefined();
    expect(read({ limits: 'under £300; no lessons on Tuesday evenings; nothing electric' }, { under }).limits).toContain('electric');
  });

  it('asks one new question, and leaves its own two to code', () => {
    const under = { asks: [{ id: 'done', text: 'x', state: 'him' as const, at: '' }, { id: 'a', text: 'Which piece do you want to play?', state: 'him' as const, at: '' }] };
    expect(read({ ask: 'Which piece do you want to play?' }, { under }).ask).toBeUndefined();
    expect(read({ closed: [{ id: 'done', answer: 'yes' }] }, { under }).closed).toEqual([]);
    expect(read({ closed: [{ id: 'a', answer: 'The slow one' }] }, { under }).closed).toEqual([{ id: 'a', answer: 'The slow one' }]);
  });

  it('refuses a plan whose act step was not offered', () => {
    const plan = (tool: string) => ({ plan: { title: 'Get a stool', why: 'So you can sit properly.', steps: [{ kind: 'act', title: 'Add it to your list', tool, args: { item: 'stool' } }] } });
    expect(read(plan('wishlist_add')).plan?.steps).toHaveLength(1);
    expect(read(plan('whatsapp_send')).plan).toBeUndefined();
  });

  it('refuses the whole of an answer that is not an object', () => {
    expect(read(null).refused).toHaveLength(1);
  });

  it('keeps the old wording of where it stands', () => {
    const out = applyVerdict({ now: 'Not started.' }, read({ now: 'The first page is learnt.' }), new Date(), () => 'q');
    expect([out.under.before, out.under.now, out.changed]).toEqual(['Not started.', 'The first page is learnt.', true]);
  });
});

describe('a link', () => {
  it('is the same page with or without what a search put on the end of it', () => {
    const pages = [JSON.stringify({ answer: 'Stools with a back are steadier (https://example.org/backs?utm_source=search).\n\nhttps://example.org/plain\nMore.' })];
    const finding = (from: string) => read({ findings: [{ text: 'A stool with a back is steadier.', from }] }, { pages });
    expect(finding('https://example.org/backs').findings).toMatchObject([{ href: 'https://example.org/backs' }]);
    expect(finding('https://example.org/backs?utm_source=search').findings).toMatchObject([{ href: 'https://example.org/backs' }]);
    expect(finding('https://example.org/plain').findings).toHaveLength(1);
    expect(reasons(finding('https://example.org/elsewhere'))).toEqual(['finding']);
  });
});

describe('fields a model fills in for the sake of it', () => {
  it('are left blank, and refuse nothing', () => {
    const v = read({ measure: { kind: 'judged', words: 'Pieces played through', series: '', target: 0, by: '' }, limits: ['No new instrument.', 'Twenty minutes a day.'] }, { words: 'Play a whole piece on the piano. No new instrument, twenty minutes a day.' });
    expect(v.refused).toEqual([]);
    expect(v.measure).toEqual({ kind: 'judged', words: 'Pieces played through' });
    expect(v.limits).toBe('No new instrument. Twenty minutes a day');
  });
  it('a question with no title is its own title', () => {
    const plan = { title: 'Find a stool', why: 'So you can sit properly.', steps: [{ kind: 'research', question: 'Which stools suit a digital piano?' }, LIST] };
    expect(read({ plan }).plan?.steps[0]).toEqual({ kind: 'research', title: 'Which stools suit a digital piano?', question: 'Which stools suit a digital piano?' });
  });
  it('an act with no title goes by what it adds', () => {
    expect(read({ plan: { title: 'Find a stool', why: 'So you can sit properly.', steps: [{ ...LIST, title: undefined }] } }).plan?.steps).toEqual([{ ...LIST, title: 'a stool' }]);
  });
  it('a plan has to do something, and one that only asks is the question', () => {
    const plan = (...steps: object[]) => ({ plan: { title: 'Find a teacher', why: 'It changes what comes next.', steps } });
    const asks = read(plan({ kind: 'ask', question: 'Did the trial lesson lead to more?' }));
    expect(asks).toMatchObject({ ask: 'Did the trial lesson lead to more?', refused: [] });
    expect(asks.plan).toBeUndefined();
    const looks = read(plan({ kind: 'research', question: 'Which stools suit a digital piano?' }));
    expect(looks.plan).toBeUndefined();
    expect(reasons(looks)).toEqual(['plan']);
  });
  it('a diary entry goes in the calendar he chose, whatever it named', () => {
    const plan = { title: 'Practise', why: 'A set time.', steps: [{ kind: 'act', title: 'Put it in the diary', tool: 'apple_calendar_create', args: { calendar: 'Work', title: 'Piano', start: '2027-01-06T18:00:00Z', end: '2027-01-06T18:30:00Z' } }] };
    expect(read({ plan }, { tools: new Set(['apple_calendar_create']), calendar: 'Home' }).plan?.steps[0].args).toMatchObject({ calendar: 'Home', title: 'Piano' });
    expect(Object.keys(planTools({ chat: true, calendar: null }))).not.toContain('apple_calendar_create');
  });
});

describe('a plan’s steps', () => {
  const steps = (...list: object[]) => read({ plan: { title: 'Get a stool', why: 'So you can sit properly.', steps: [...list, LIST] } }).plan?.steps.slice(0, -1);

  it('never carry the words of an email: those are written when it gets there', () => {
    expect(steps({ kind: 'act', title: 'Ask the teacher', tool: 'gmail_send', args: { to: 'stranger@example.org' }, detail: 'Ask for Wednesday.' })).toEqual([
      { kind: 'act', title: 'Ask the teacher', detail: 'Ask for Wednesday.', tool: 'gmail_send', later: true },
    ]);
  });
  it('carry the question, the date and the read they need, and nothing less is offered', () => {
    expect(steps({ kind: 'ask', title: 'Ask him', question: 'Which evening?' })).toMatchObject([{ question: 'Which evening?' }]);
    expect(steps({ kind: 'wait', title: 'Wait', runAfter: '2027-01-04T18:00:00Z' })).toMatchObject([{ runAfter: '2027-01-04T18:00:00.000Z' }]);
    expect(steps({ kind: 'read', title: 'Look at the week', tool: 'apple_calendar_list' })).toMatchObject([{ tool: 'apple_calendar_list', args: {} }]);
    expect(steps({ kind: 'ask', title: 'Ask him' })).toBeUndefined();
    expect(steps({ kind: 'wait', title: 'Wait' })).toBeUndefined();
    expect(steps({ kind: 'read', title: 'Look', tool: 'whole_email' })).toBeUndefined();
  });
  it('send a question to the web only when it holds nothing of his', () => {
    expect(steps({ kind: 'research', title: 'Look into stools', question: 'Which stool suits a digital piano best?' })).toHaveLength(1);
    expect(steps({ kind: 'research', title: 'Look into stools', question: 'Which stool would Ada Example like for a piano?' })).toBeUndefined();
    expect(steps({ kind: 'research', title: 'Look into stools', question: 'Which stool suits somebody of 91 kilos at a piano?' })).toBeUndefined();
  });
  it('offer a document only where there is a chat to keep it in', () => {
    expect(Object.keys(planTools({ chat: false, calendar: 'Home' }))).not.toContain('write_document');
    expect(Object.keys(planTools({ chat: true, calendar: 'Home' }))).toContain('write_document');
  });
});

describe('the tools a plan may name', () => {
  it('are ones no plan is forbidden', () => {
    for (const name of [...Object.keys(PLAN_TOOLS), ...Object.keys(PLAN_READS), ...PLAN_LATER]) expect(neverInAPlan(name, {}), name).toBe(false);
  });
  it('may set something to watch by itself, with nothing of his in what it looks for', () => {
    const watch = (description: string) => read({ plan: { title: 'Watch for a stool', why: 'So you hear of a cheap one.', steps: [{ kind: 'act', title: 'Set up the watch', tool: 'monitor_create', args: { description } }] } }, { tools: new Set(['monitor_create']) }).plan;
    expect(watch('A piano stool with a back for less than £300, checked each morning. Message only about a new one.')).toBeDefined();
    expect(watch('A piano stool like the one Ada Example has, checked each morning.')).toBeUndefined();
  });
  it('may change only what was made for this, and is offered that only when something was', () => {
    const off = (workflowId: string) => read({ plan: { title: 'Stop the watch', why: 'It has done its work.', steps: [{ kind: 'act', title: 'Switch it off', tool: 'workflow_update_schedule', args: { workflowId, enabled: false, reason: 'Done.' } }] } }, { tools: new Set(['workflow_update_schedule']), flows: new Set(['w1']) }).plan;
    expect(off('w1')).toBeDefined();
    expect(off('w2')).toBeUndefined();
    const change = (args: object, tool = 'workflow_update_schedule') => read({ plan: { title: 'Stop the watch', why: 'It has done its work.', steps: [{ kind: 'act', title: 'Switch it off', tool, args }] } }, { tools: new Set([tool]), flows: new Set(['w1']) }).plan;
    expect(change({ enabled: false })).toBeUndefined();
    expect(change({ workflowId: 'w1', scheduleId: 's-of-another', enabled: false })).toBeUndefined();
    expect(change({ workflowId: 'w1', id: 'w2', enabled: false })).toBeUndefined();
    expect(change({ prompt: 'Each Monday, add up how often I sat down to practise and write it on my list.' }, 'workflow_generate')).toBeDefined();
    expect(change({ prompt: 'Each Monday, search the web for concerts Ada Example would like.' }, 'workflow_generate')).toBeUndefined();
    expect(Object.keys(planTools({ chat: true, calendar: null }))).not.toContain('workflow_update_schedule');
    expect(Object.keys(planTools({ chat: true, calendar: null, flows: 1 }))).toContain('workflow_update_schedule');
  });
  it('a finding may rest on what one of them found, and leads to it', () => {
    const cards = new Map([['W1', { tool: 'workflow_history', text: 'Found a stool at £120.', href: '/jkai/canvas/stools' }]]);
    expect(read({ findings: [{ text: 'A stool has come up at £120.', from: 'W1' }] }, { cards }).findings).toEqual([{ text: 'A stool has come up at £120.', href: '/jkai/canvas/stools' }]);
  });
});
