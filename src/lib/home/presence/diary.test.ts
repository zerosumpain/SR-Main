import { describe, expect, it } from 'vitest';
import { TRIPS_CALENDAR, diaryItems, effectsOf, noiseTitles, occurrenceOf, readDiary, toSettle, type DiarySource, type Reading, type Readings } from './diary';

const HOUSE = ['ann', 'bob', 'cat'];
const e = (title: string, start: string, end: string | null = null, extra: Partial<DiarySource> = {}): DiarySource => ({ title, start, end, location: null, calendar: 'Family calendar', ...extra });
const said = (r: Partial<Reading>): Reading => ({ effect: 'ignore', who: [], why: 'x', because: null, sure: true, by: 'jkai', ...r });
const read = (sources: DiarySource[], readings: Readings = {}, hidden: string[] = []) => readDiary(diaryItems(sources, '2027-01-01', '2027-03-01'), readings, new Set(hidden), HOUSE);

describe('when an entry is', () => {
  it('reads a whole-day entry up to the day before its end, and never into the next', () => {
    expect(occurrenceOf({ start: '2027-02-15T00:00:00.000Z', end: '2027-02-20T00:00:00.000Z' })).toEqual({ from: '2027-02-15', to: '2027-02-19', start: null, end: null });
    expect(occurrenceOf({ start: '2027-02-15', end: null })).toEqual({ from: '2027-02-15', to: '2027-02-15', start: null, end: null });
  });
  it('reads a timed entry on the London clock', () => {
    expect(occurrenceOf({ start: '2027-06-10T17:30:00Z', end: '2027-06-10T18:30:00Z' })).toEqual({ from: '2027-06-10', to: '2027-06-10', start: 18 * 60 + 30, end: 19 * 60 + 30 });
  });
  it('has nothing to say of a date it cannot read', () => expect(occurrenceOf({ start: 'soon', end: null })).toBeNull());
});

describe('the entries', () => {
  const weekly = ['2027-01-06', '2027-01-13', '2027-01-20', '2027-01-27'].map((d) => e('Cat PE', `${d}T00:00:00Z`));
  it('is one thing when it comes round every week, and the same copy twice is once', () => {
    const items = diaryItems([...weekly, weekly[0]], '2027-01-01', '2027-03-01');
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ key: 'cat pe', standing: true });
    expect(items[0].on).toHaveLength(4);
  });
  it('is two things when it is twice', () => {
    expect(diaryItems([e('Dentist', '2027-01-06T09:00:00Z'), e('Dentist', '2027-02-10T09:00:00Z')], '2027-01-01', '2027-03-01').map((i) => i.key)).toEqual(['dentist@2027-01-06', 'dentist@2027-02-10']);
  });
  it('leaves out what is outside the window and keeps what runs into it', () => {
    expect(diaryItems([e('Old', '2026-11-01'), e('Away', '2026-12-28', '2027-01-03')], '2027-01-01', '2027-03-01').map((i) => i.title)).toEqual(['Away']);
  });
});

describe('whose word counts', () => {
  const half = e('Half term', '2027-02-15', '2027-02-20');
  it('knows a school break by its name before anybody has read it', () => {
    expect(read([half])[0].reading).toMatchObject({ effect: 'school-off', by: 'rule' });
    expect(read([e('Plans', '2027-02-15')])[0].reading).toBeNull();
  });
  it('puts his word over his filter, and his filter over jkai', () => {
    const jkai = { 'plans@2027-02-15': said({ effect: 'away', who: ['ann'] }) }, plans = e('Plans', '2027-02-15', '2027-02-18');
    expect(read([plans], jkai)[0].reading?.by).toBe('jkai');
    expect(read([plans], jkai, ['plans'])[0].reading).toMatchObject({ effect: 'ignore', by: 'filter' });
    expect(read([plans], { 'plans@2027-02-15': said({ effect: 'away', who: ['bob'], by: 'john' }) }, ['plans'])[0].reading).toMatchObject({ effect: 'away', who: ['bob'], by: 'john' });
  });
  it('lets jkai say who is on a planned trip, and only him say it is off', () => {
    const trip = e('The sea', '2027-01-10', '2027-01-15', { calendar: TRIPS_CALENDAR }), k = 'the sea@2027-01-10';
    expect(read([trip], { [k]: said({ effect: 'ignore', why: 'A copy.' }) })[0].reading).toMatchObject({ effect: 'away', who: HOUSE, by: 'rule' });
    expect(read([trip], { [k]: said({ effect: 'away', who: ['ann'] }) })[0].reading).toMatchObject({ who: ['ann'], by: 'jkai' });
    expect(read([trip], { [k]: said({ effect: 'ignore', by: 'john' }) })[0].reading).toMatchObject({ effect: 'ignore', by: 'john' });
  });
  it('takes a planned trip as everybody away until it is read', () => {
    expect(read([e('The sea', '2027-01-10', '2027-01-15', { calendar: TRIPS_CALENDAR })])[0].reading).toMatchObject({ effect: 'away', who: HOUSE });
  });
});

describe('what code does not allow', () => {
  const one = (source: DiarySource, r: Partial<Reading>) => { const k = diaryItems([source], '2027-01-01', '2027-03-01')[0].key; return read([source], { [k]: said(r) })[0].reading!; };
  it('does not use an absence that is an appointment, or that says nobody', () => {
    expect(one(e('Meeting', '2027-01-06T09:00:00Z', '2027-01-06T10:00:00Z'), { effect: 'away', who: ['ann'] }).sure).toBe(false);
    expect(one(e('London', '2027-01-06', '2027-01-08'), { effect: 'away' }).sure).toBe(false);
    expect(one(e('London', '2027-01-06', '2027-01-08'), { effect: 'away', who: ['ann'] }).sure).toBe(true);
  });
  it('does not shut the school for an afternoon, or for a season', () => {
    expect(one(e('No school', '2027-01-06T13:00:00Z', '2027-01-06T15:00:00Z'), { effect: 'school-off' }).sure).toBe(false);
    expect(one(e('Half term', '2027-02-15T09:00:00Z', '2027-02-19T15:00:00Z'), { effect: 'school-off' }).sure).toBe(true);
    expect(one(e('Hols', '2027-01-06', '2027-06-06'), { effect: 'school-off' }).sure).toBe(false);
  });
  it('shows an entry that names nobody, as nobody\'s in particular', () => {
    expect(one(e('Dentist', '2027-01-06T09:00:00Z'), { effect: 'out', sure: false })).toMatchObject({ effect: 'out', who: [], sure: true });
    expect(one(e('A show', '2027-01-06'), { effect: 'away', sure: false })).toMatchObject({ effect: 'out', sure: true });
    expect(one(e('Boys skiing', '2027-01-06', '2027-01-12'), { effect: 'away', who: ['bob'], sure: false }).sure).toBe(false);
  });
  it('knows only the household', () => expect(one(e('London', '2027-01-06', '2027-01-08'), { effect: 'away', who: ['ann', 'stranger'] }).who).toEqual(['ann']));
});

describe('what it does to the forecast', () => {
  it('gives each effect its own place, and an unsure one none', () => {
    const items = read([e('Half term', '2027-02-15', '2027-02-20'), e('Ann in London', '2027-01-20', '2027-01-22'), e('Bob off', '2027-01-11'), e('Dentist', '2027-01-12T09:00:00Z', '2027-01-12T09:30:00Z', { location: 'High St' }), e('Maybe', '2027-01-13', '2027-01-15')], {
      'ann in london@2027-01-20': said({ effect: 'away', who: ['ann'] }), 'bob off@2027-01-11': said({ effect: 'off-work', who: ['bob'] }), 'dentist@2027-01-12': said({ effect: 'out', who: ['cat'] }), 'maybe@2027-01-13': said({ effect: 'away', who: ['cat'], sure: false }),
    });
    expect(effectsOf(items)).toEqual({
      holidays: [{ from: '2027-02-15', to: '2027-02-19', label: 'Half term' }], away: [{ subject: 'ann', from: '2027-01-20', to: '2027-01-21', title: 'Ann in London' }], offWork: [{ subject: 'bob', from: '2027-01-11', to: '2027-01-11', title: 'Bob off' }],
      plans: [{ key: 'dentist@2027-01-12', title: 'Dentist', who: ['cat'], date: '2027-01-12', start: 540, end: 570, location: 'High St' }],
    });
  });
  it('says an appointment once when it was put in twice', () => {
    const twice = [e('Dentist', '2027-01-12T09:00:00Z'), e('Dentist', '2027-01-12T09:10:00Z')];
    expect(effectsOf(read(twice, { 'dentist@2027-01-12': said({ effect: 'out' }) })).plans).toHaveLength(1);
  });
  it('asks about an unsure absence even once it has gone by, and not about an appointment', () => {
    const items = read([e('A stay', '2027-01-06', '2027-01-08'), e('Quiz', '2027-01-09')], {
      'a stay@2027-01-06': said({ effect: 'away', who: ['ann'], sure: false }), 'quiz@2027-01-09': said({ effect: 'out', who: ['ann'], sure: false }) });
    expect(items.filter(toSettle).map((i) => i.title)).toEqual(['A stay']);
  });
  it('calls a name noise only when it always is', () => {
    const items = read([e('Plans', '2027-01-06'), e('Plans', '2027-02-10'), e('Advert', '2027-01-07')], { 'plans@2027-01-06': said({}), 'plans@2027-02-10': said({ effect: 'out', who: ['ann'] }), 'advert@2027-01-07': said({}) });
    expect(noiseTitles(items)).toEqual(['advert']);
  });
});
