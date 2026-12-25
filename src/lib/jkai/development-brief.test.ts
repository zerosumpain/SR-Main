import { describe, expect, it } from 'vitest';
import {
  briefLane, criterionFindings, lintBrief, parseCriteriaJudgement, parseLane, routeExists, routeOwner,
} from './development-brief';

// Patterns in the shape the deployed codegraph snapshot stores them.
const MANIFEST = ['/', '/blog', '/blog/[slug]', '/jkai/develop', '/jkai/develop/[id]', '/projects', '/projects/[slug]/[...path]', '/home/people', '/news', '/news/[[topic]]'];
const clean = { outcome: 'Show weekly reading streaks on the blog index', criteria: ['The /blog page shows a streak count above the post list'], routes: ['/blog'] };

describe('lane', () => {
  it('reads the model lane leniently and refuses anything that is not one of the three', () => {
    expect(parseLane({ lane: 'studio', reason: 'A standalone toy.\nSecond line' })).toEqual({ lane: 'studio', reason: 'A standalone toy.' });
    expect(parseLane({ lane: 'other-repo', reason: 'x', repo: 'zerosumpain/marble-run' })?.repo).toBe('zerosumpain/marble-run');
    expect(parseLane({ lane: 'sandbox', reason: 'x' })).toBeUndefined();
    expect(parseLane('site')).toBeUndefined();
    expect(parseLane(undefined)).toBeUndefined();
  });

  it('knows which repository serves a path, honouring the registry exclusions', () => {
    expect(routeOwner('/health/sleep')?.repo).toBe('zerosumpain/SR-Health');
    expect(routeOwner('/drive')?.repo).toBe('zerosumpain/SR-Drive');
    // /jkai belongs to SR-Jkai-Core except what Main still serves.
    expect(routeOwner('/jkai/develop/abc')).toBeNull();
    expect(routeOwner('/jkai/canvas')?.repo).toBe('zerosumpain/SR-Workflows');
    expect(routeOwner('/healthy-eating')).toBeNull();
    expect(routeOwner('/blog')).toBeNull();
  });

  it('sends the sausage generator to the Marble Run repo, whatever the model said', () => {
    // The 2026-09-25 case: groomed into /marble-run and accepted in four minutes.
    const lane = briefLane({ outcome: 'A random sausage generator', criteria: ['Pressing Generate shows a sausage'], routes: ['/marble-run'], lane: { lane: 'site', reason: 'It is a page' } });
    expect(lane).toMatchObject({ lane: 'other-repo', repo: 'zerosumpain/marble-run', source: 'rule' });
    expect(briefLane({ outcome: 'Add a new level to the marble run', criteria: ['x'], routes: [] }).lane).toBe('other-repo');
  });

  it('takes the model lane when no rule applies, and says so when nothing checked it', () => {
    expect(briefLane({ ...clean, lane: { lane: 'studio', reason: 'Standalone explainer' } })).toMatchObject({ lane: 'studio', source: 'grooming' });
    expect(briefLane(clean)).toMatchObject({ lane: 'site', source: 'unchecked' });
  });
});

describe('routes', () => {
  it('matches concrete paths and parameter shapes against SvelteKit patterns', () => {
    expect(routeExists('/blog/my-post', MANIFEST)).toBe(true);
    expect(routeExists('/blog/[id]', MANIFEST)).toBe(true);
    expect(routeExists('/blog/:slug', MANIFEST)).toBe(true);
    expect(routeExists('/news', MANIFEST)).toBe(true);
    expect(routeExists('/news/politics', MANIFEST)).toBe(true);
    expect(routeExists('/projects/x/a/b', MANIFEST)).toBe(true);
    expect(routeExists('/jkai/develop/', MANIFEST)).toBe(true);
    expect(routeExists('/blog/a/b', MANIFEST)).toBe(false);
    expect(routeExists('/sausages', MANIFEST)).toBe(false);
  });

  it('blocks a target route that does not exist unless it is proposed as new', () => {
    const missing = lintBrief({ ...clean, routes: ['/blog/streaks/history'] }, MANIFEST, 2);
    expect(missing.findings).toContainEqual(expect.objectContaining({ kind: 'route', severity: 'block', subject: '/blog/streaks/history' }));
    const proposed = lintBrief({ ...clean, routes: ['/blog/streaks/history'], newRoutes: ['/blog/streaks/history'] }, MANIFEST, 2);
    expect(proposed.findings.filter(f => f.kind === 'route')).toEqual([]);
  });

  it('warns when a "new" route already exists, and leaves routes unchecked without a manifest', () => {
    expect(lintBrief({ ...clean, newRoutes: ['/news'] }, MANIFEST, 1).findings).toContainEqual(expect.objectContaining({ subject: '/news', severity: 'warn' }));
    const blind = lintBrief({ ...clean, routes: ['/anything'] }, null, 1);
    expect(blind.routesChecked).toBe(false);
    expect(blind.findings.filter(f => f.kind === 'route')).toEqual([]);
  });
});

describe('criteria', () => {
  it('passes a criterion that names a page and a visible result', () => {
    expect(criterionFindings('The /blog page shows a streak count above the post list')).toEqual([]);
    expect(criterionFindings('Clicking Save keeps the comparison after a reload')).toEqual([]);
  });

  it('blocks judgements, and fragments too short to check', () => {
    expect(criterionFindings('The page is intuitive and user-friendly')[0]).toMatchObject({ kind: 'criterion', severity: 'block' });
    expect(criterionFindings('Fast')[0]).toMatchObject({ severity: 'block' });
    // A judgement word beside something observable is fine.
    expect(criterionFindings('The table renders properly at phone width with no horizontal scroll')).toEqual([]);
  });

  it('blocks criteria the synthetic preview cannot satisfy, unless they ask for sample data', () => {
    expect(criterionFindings('Shows my real steps from WHOOP for today')[0]).toMatchObject({ kind: 'preview', severity: 'block' });
    expect(criterionFindings('Sends an email to the owner when the form is submitted')[0]).toMatchObject({ kind: 'preview', severity: 'block' });
    expect(criterionFindings('The page loads with production data on strangeramblings.com')[0]).toMatchObject({ kind: 'preview', severity: 'block' });
    expect(criterionFindings('Shows the WHOOP recovery card filled from labelled sample data')).toEqual([]);
    expect(criterionFindings('The Life360 panel shows the last reading time')[0]).toMatchObject({ kind: 'preview', severity: 'warn' });
  });

  it('reads the model pass, ignoring anything it cannot attach to a criterion', () => {
    const criteria = ['A', 'B'];
    expect(parseCriteriaJudgement('```json\n{"criteria":[{"index":0,"checkable":true},{"index":1,"checkable":false,"reason":"Taste"}]}\n```', criteria))
      .toEqual([{ kind: 'criterion', severity: 'block', subject: 'B', message: 'Taste', source: 'model' }]);
    expect(parseCriteriaJudgement('{"criteria":[{"index":7,"checkable":false}]}', criteria)).toEqual([]);
    expect(parseCriteriaJudgement('not json', criteria)).toEqual([]);
  });
});
