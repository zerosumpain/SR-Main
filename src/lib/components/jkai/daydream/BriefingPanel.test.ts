import { describe, expect, it } from 'vitest';
import type { ComponentProps } from 'svelte';
import { render } from 'svelte/server';
import BriefingPanel from './BriefingPanel.svelte';
import {
  BRIEFING_SOURCE_CATALOG,
  DEFAULT_BRIEFING_PROFILE,
  type BriefingProfile,
} from '$lib/constants/briefing';
import type { BriefingData } from '$lib/briefing/types';

const profile = (): BriefingProfile => structuredClone(DEFAULT_BRIEFING_PROFILE);

const sourceCatalog = () => BRIEFING_SOURCE_CATALOG.map((source) => ({
  ...source,
  preference: profile().sources[source.key],
  connection: source.mode === 'native' ? 'native' as const : 'connected' as const,
}));

const latestBriefing: BriefingData = {
  id: 'briefing-1',
  trigger: 'workflow',
  status: 'complete',
  startedAt: '2026-09-01T06:30:00.000Z',
  finishedAt: '2026-09-01T06:31:00.000Z',
  title: 'Tuesday briefing',
  markdown: 'The day starts with one clear priority.',
  sources: ['memory', 'weather'],
  llmCalls: 1,
  costUsd: 0.012,
  detail: {
    headline: 'A clear start, with one thing worth watching',
    dateLabel: 'Tue 1 Sep',
    generatedAt: '2026-09-01T06:31:00.000Z',
    timezone: 'Europe/London',
    location: { isHome: true, label: 'Home', accuracyM: 12 },
    weather: {
      home: { label: 'Home', nowC: 16, minC: 12, maxC: 19, precipProbMaxPct: 20, windKph: 8 },
      here: null,
      sameSpot: true,
    },
    knowledge: null,
    memories: [{
      id: 'memory-1',
      category: 'preference',
      content: 'Short operational summaries are easier to act on.',
      confidence: 'high',
      createdAt: '2026-09-01T05:45:00.000Z',
    }],
    facts: [{ section: 'Weather', label: 'Rain', value: '20%', source: 'weather-home' }],
    gaps: [],
    sources: [
      { key: 'weather-home', label: 'Weather at home', status: 'ok', detail: '16°C' },
      { key: 'memories', label: 'New memories', status: 'ok', detail: '1 recent memory' },
    ],
  },
};

function renderPanel(briefings: BriefingData[], today: ComponentProps<typeof BriefingPanel>['today'] = null) {
  return render(BriefingPanel, {
    props: {
      embedded: true,
      today,
      data: {
        briefings,
        enabled: true,
        topics: ['Current projects'],
        profile: profile(),
        sourceCatalog: sourceCatalog(),
        workflowId: 'workflow-1',
        schedule: { display: 'Daily at 06:30', expr: '30 6 * * *' },
      },
    },
  }).body;
}

describe('BriefingPanel composition', () => {
  it('opens the briefing on the deck and rollup, keeps the memory handoff, and links every day out', () => {
    const html = renderPanel([latestBriefing]);

    // The headline and the memory handoff survived the rebuild.
    expect(html).toContain('A clear start, with one thing worth watching');
    expect(html).toContain('Short operational summaries are easier to act on.');
    // The run deck.
    expect(html).toContain('Sources reporting');
    expect(html).toContain('Facts used');
    // Every rollup cell points at the day page's matching section, and the
    // strip links the day itself. The evidence drawer moved there wholesale.
    expect(html).toContain('/jkai/daydreams/briefing/briefing-1#sec-weather');
    expect(html).toContain('/jkai/daydreams/briefing/briefing-1#sec-run-health');
    expect(html).toContain('href="/jkai/daydreams/briefing/briefing-1"');
    expect(html).not.toContain('Sources and evidence');
    expect(html).not.toContain('What goes in your morning briefing');
  });

  it('opens on what today comes down to, with its answers, what came of yesterday and what was left out', () => {
    const card = { from: 'needs' as const, href: null, score: 30, points: { day: 24, ask: 6, thought: 0, fresh: 0, you: 0, said: 0 } };
    const html = renderPanel([latestBriefing], {
      brief: {
        day: '2026-09-02', at: '2026-09-02T05:30:00.000Z', headline: 'Send the club form before tonight', written: 'jkai', missing: [], refused: [],
        matters: [{ id: 'mail:m1', cards: ['mail:m1'], title: 'Send the club form', why: 'The list closes tonight.', next: 'Reply with the form attached', by: 'jkai', due: null, href: '/x', quiet: false }],
        before: [{ title: 'Ring the garage', came: 'open', href: null }],
        weighed: [{ ...card, id: 'mail:m1', title: 'Send the club form', came: 'picked', why: null }, { ...card, id: 'mail:m2', title: 'Renew the library card', came: 'passed', why: 'It runs until March.' }],
      },
      now: { 'mail:m1': { came: 'open', version: null, answers: [{ op: 'done', label: 'Done', tone: 'yes' }, { op: 'ask', label: 'Do it with jkai', ask: 'Help me' }] } },
    });
    for (const said of ['Send the club form before tonight', 'The list closes tonight.', 'jkai can', 'Ring the garage', 'still open', 'Renew the library card', 'It runs until March.', '1 more was weighed and left out', 'The message goes at 07:00']) expect(html).toContain(said);
    // jkai said it could, so that is the filled button.
    expect(html).toMatch(/class="cta sm[^"]*"[^>]*>Do it with jkai/);
  });

  it('renders configuration instead of an empty legacy briefing', () => {
    const html = renderPanel([]);

    expect(html).toContain('What goes in your morning briefing');
    expect(html).toContain('What matters most');
    expect(html).not.toContain('Sources reporting');
    expect(html).not.toContain('Earlier days');
  });
});
