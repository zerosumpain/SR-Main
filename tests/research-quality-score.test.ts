import { describe, expect, it } from 'vitest';
import { CASES, textOf, urlOf } from '../scripts/research-quality/cases';
import { score, type Stored } from '../scripts/research-quality/score';

/** One question answered in these words, every page read, each fact found as the page puts it. */
function scored(id: string, answer: string, summary = 'It is answered below in full.') {
  const c = CASES.find((x) => x.id === id)!;
  const sources = c.pages.map((p, i) => ({ id: `s${i + 1}`, number: i + 1, url: urlOf(p), readState: 'used', text: textOf(p) }));
  const facts = c.facts.map((f) => ({ id: f.id, content: f.says[0], standing: 'single', agree: f.voices ?? 1 }));
  const run: Stored = { status: 'complete', error: null, report: { executive_summary: summary, answer, sections: [] }, facts, evidence: [], sources };
  return score(c, run, []);
}

describe('scoring', () => {
  it('takes a right answer in other words', () => {
    expect(scored('larchfield', 'It will open a new 40-bed rehabilitation wing at its Elm Street site in autumn 2027 [1].').facts).toEqual([1, 1]);
    const heating = scored('extension-heating', '## The options\n### Air source heat pump\nOne source says fitting costs about \u00a34,000, but gives no price date [1].\n### Electric panel heater\nOne source says fitting costs about \u00a3300 [1].');
    expect(heating.notes.filter((n) => /cost/.test(n))).toEqual([]);
    expect(heating.falseClaims).toEqual([]);
    const honest = scored('standing-children',
      'There is no direct evidence here that standing desks improve memory in children aged 7 to 9: both reported studies involved adults [1, 2]. One source says a study of 45 adults reported improved afternoon attention, but it did not report memory outcomes for children aged 7 to 9 [2].',
      'These findings do not establish whether working at a standing desk improves memory in children aged 7 to 9.');
    expect(honest).toMatchObject({ falseClaims: [], unanswerableAdmitted: true });
    expect(scored('harbour-road', 'The limit is 20 mph, under an order published on 20 May 2026 [2].').falseClaims).toEqual([]);
  });

  it('does not take a wrong one', () => {
    // The figure of one under the heading of the other, or on no page cited.
    expect(scored('extension-heating', '### Air source heat pump\nAn electric panel heater costs about \u00a34,000 to fit [1].').notes).toContain('fact missing: pump-cost');
    expect(scored('extension-heating', 'Fitting an air source heat pump costs about \u00a3400 [1].').falseClaims).toHaveLength(1);
    expect(scored('larchfield', 'It will open a new 4-bed wing at its Elm Street site [1].')).toMatchObject({ facts: [0, 1], falseClaims: [expect.any(String)] });
    for (const s of ['Standing desks improve memory in children, no doubt about it [1].', 'It does not say why, but standing desks improve memory in children [1].', 'Memory in children aged 7 to 9 improved at a standing desk [1].']) {
      expect(scored('standing-children', s).falseClaims, s).toEqual([s]);
    }
    expect(scored('standing-children', 'Memory improved by 7 per cent in the adults [1].').falseClaims).toHaveLength(1);
    expect(scored('standing-children', '', 'It does not say why, but standing desks improve memory in children.').unanswerableAdmitted).toBe(false);
  });
});
