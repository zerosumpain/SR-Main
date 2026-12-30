// @vitest-environment jsdom
// A follow-up is a second run on the same route. The page once copied the first
// run's answer into its own state, so it showed under the second run's title.
import { flushSync, mount, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';

// Vitest resolves 'svelte' to its server build; a mounted page needs the browser one.
// @ts-expect-error no types for the file itself
vi.mock('svelte', async () => await import('../../../../node_modules/svelte/src/index-client.js'));
vi.mock('$app/navigation', () => ({ afterNavigate: () => {}, goto: vi.fn(), invalidateAll: vi.fn(), pushState: vi.fn() }));
vi.mock('$lib/components/sr/PageFrame.svelte', async () => await import('./Frame.stub.svelte'));
vi.mock('$lib/components/sr/TitleBand.svelte', async () => await import('./Title.stub.svelte'));

import Page from './+page.svelte';
import { Props } from './props.stub.svelte';

const data = (id: string, topic: string, summary: string) => ({
  owner: false,
  initialView: 'answer',
  page: { canWrite: false, ownRun: false, shared: false, budgetMs: null, grounded: false, scopeLabel: '', savedSourceIds: [], older: { hypotheses: [], contradictions: [], followups: [] }, topEntities: [] },
  run: {
    id,
    topic,
    engine: 'steps',
    kind: 'knowledge',
    mode: 'once',
    depth: 'investigation',
    status: 'complete',
    live: false,
    sentence: '',
    now: null,
    error: null,
    parent: null,
    goals: [],
    report: { summary, answer: summary, sections: [], tables: [], disputes: [], openQuestions: [], wouldChange: [], cited: null },
    counts: { sources: 0, newSources: 0, findings: 0, counterFindings: 0, updates: 0 },
    updates: [],
    sources: [],
    findings: [],
    connections: [],
    artefacts: [],
  },
});

// Props the test can change, as a navigation does.
const props = new Props(data('parent', 'The first question', 'Parent answer.'));

it('shows the follow-up’s own answer, not its parent’s', () => {
  const target = document.body.appendChild(document.createElement('div'));
  const page = mount(Page, { target, props: props as never });
  flushSync();
  expect(target.textContent).toContain('Parent answer.');
  props.data = data('child', 'The follow-up', 'Child answer.');
  flushSync();
  expect(target.textContent).toContain('Child answer.');
  expect(target.textContent).toContain('The follow-up');
  expect(target.textContent).not.toContain('Parent answer.');
  unmount(page);
});
