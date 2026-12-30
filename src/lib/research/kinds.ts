/**
 * What makes one type of research different from another, as data.
 *
 * One engine runs them all. A recipe says where it looks, what the planner is
 * told, how a finding is judged, what counts as a test of it, and the shape of
 * the answer. PURE: a page may import it for the names.
 */
import type { ResearchKind } from './types';

export interface Recipe {
  kind: ResearchKind;
  label: string;
  /** One line, for choosing it. */
  blurb: string;
  /** Source adapter ids, best first ($lib/research/sources/registry). The paid one comes last. */
  sources: string[];
  /** What the step that plans the searches is told. */
  planner: string;
  /** How the step that reads a page decides what is worth recording. */
  judge: string;
  /** `finding`: look for evidence against what was found. `idea`: make ideas from it, then look for each one existing already. */
  tests: 'finding' | 'idea';
  /** What the step that doubts is told. */
  doubter: string;
  /** `ours`: the writer is asked for its own weighing there, which has no page to cite (`steps/judgement.ts`). */
  sections: Array<{ key: string; title: string; brief: string; ours?: boolean }>;
  tables?: Array<{ title: string; columns: string[] }>;
  /** The first plan sets criteria, before any option is scored, and code makes them the table's columns. */
  setsCriteria?: boolean;
  /** Only papers count. */
  papersOnly?: boolean;
  /** People appear only for a public role they hold. */
  publicRolesOnly?: boolean;
  writer: string;
  /** Share of the statements needing a source that must carry a citation before the answer is asked for again. */
  citedAtLeast: number;
}

/** How to word a search for each source: they are not one search engine. */
export const SOURCE_HINTS: Record<string, string> = {
  web: 'the open web. Costs money: only for a gap you name. Ordinary search words.',
  grounded: 'an assisted web search. Ask a full question in one sentence.',
  govuk: 'government guidance, policy papers and announcements. Two to five plain words.',
  legislation: 'Acts and regulations. Words from the title.',
  caselaw: 'court and tribunal judgments. Two to five words.',
  parliament: 'debates, bills and committee papers. Two to four words.',
  ons: 'official statistics. Two to four words.',
  datagovuk: 'published datasets. Two to four words.',
  crossref: 'published research of every field. Words from a likely title.',
  arxiv: 'preprints in science, computing and economics. Words from a likely title.',
  europepmc: 'medicine and life science. Words from a likely title.',
  doaj: 'open access journals. Words from a likely title.',
  openalex: 'an index of research of every field. Words from a likely title.',
  github: 'code repositories. Two to four keywords, no sentence.',
  'github-issues': 'problems people reported in code. A library name and the symptom.',
  stackexchange: 'programming questions. A few keywords.',
  hackernews: 'discussion among people who build software. Two to four words.',
  npm: 'JavaScript packages. Two or three words.',
  wikipedia: 'background. The name of the thing.',
  commons: 'pictures with open licences. The name of the thing.',
  openverse: 'pictures with open licences. The name of the thing.',
  openlibrary: 'books. A subject or a title.',
  wayback: 'earlier copies of one page. The search must be a full web address.',
  gdelt: 'news from the last three months. Two to four words.',
  feeds: 'recent news from well-known publishers. Two to four words.',
};

const RECIPES: Record<ResearchKind, Recipe> = {
  knowledge: {
    kind: 'knowledge',
    label: 'Knowledge',
    blurb: 'Understand a subject: what is agreed, what is not, and what is still open.',
    sources: ['wikipedia', 'grounded', 'openalex', 'crossref', 'openlibrary', 'govuk', 'ons', 'feeds', 'web'],
    planner:
      'Cover the subject from several sides: what it is, how it works or came about, the main figures, and what people who know it disagree on. Prefer first-hand accounts and reference works to commentary. Aim for the same point from two unrelated publishers.',
    judge:
      'Record definitions, causes, figures with their dates, and any point where the page says others disagree. Leave out opinion that gives no reason.',
    tests: 'finding',
    doubter: 'Look for a reputable source that says otherwise, a later correction, or a newer figure.',
    sections: [
      { key: 'background', title: 'What it is', brief: 'The least a newcomer needs.' },
      { key: 'agreed', title: 'What sources agree on', brief: 'Only what different publishers agree on.' },
      { key: 'disputed', title: 'Where they differ', brief: 'Each side, who holds it and why.' },
      { key: 'recent', title: 'What has changed lately', brief: 'Dated developments, newest first. Say so if there are none.' },
    ],
    writer:
      'Explain the subject to a clever person new to it. Give most weight to what several publishers agree on, and say plainly when something rests on one source.',
    citedAtLeast: 0.8,
  },

  code: {
    kind: 'code',
    label: 'Code',
    blurb: 'Ways to build something: at least three approaches, with trade-offs and upkeep.',
    sources: ['github', 'npm', 'github-issues', 'stackexchange', 'hackernews', 'arxiv', 'grounded', 'web'],
    planner:
      'Find at least three different approaches, not three libraries that do the same thing: for instance an existing package, a hosted service, and building it by hand. For each, look for the repository, its reported problems, and someone who has used it in earnest. Code is read, never run.',
    judge:
      'Record what each approach does and does not do, its licence, when it was last changed, how many people maintain it, what it depends on, known bugs, and measured performance with the conditions. Name the project in every finding.',
    tests: 'finding',
    doubter: 'Look for serious open issues, a security advisory, a sign that the project is abandoned, or an account of someone who moved away from it.',
    sections: [
      { key: 'approaches', title: 'The approaches', brief: 'At least three that differ in kind, each in a short paragraph.' },
      { key: 'upkeep', title: 'Who looks after them', brief: 'Last change, maintainers and licence, from the repositories themselves.' },
      { key: 'problems', title: 'Known problems', brief: 'Open issues and limits that would matter here.' },
      { key: 'pick', title: 'Which to pick, and when not to', brief: 'A recommendation and the case where it is wrong.', ours: true },
    ],
    tables: [{ title: 'Approaches compared', columns: ['Approach', 'How it works', 'Good at', 'Poor at', 'Licence', 'Last changed'] }],
    writer:
      'Compare at least three approaches with their trade-offs. Take licence and last change from the source list, where they are given for a repository. If you found fewer than three real approaches, say so. Nothing was run: never claim that you tried it.',
    citedAtLeast: 0.8,
  },

  creative: {
    kind: 'creative',
    label: 'Creative',
    blurb: 'New ideas: borrow from distant fields, combine, try to break them, check they are new.',
    sources: ['wikipedia', 'openalex', 'arxiv', 'crossref', 'openlibrary', 'hackernews', 'github', 'grounded', 'web'],
    planner:
      'Do not search for ideas on this question. First name the bare problem underneath it, with the subject taken out. Then pick three to five distant fields that have solved that bare problem, such as biology, logistics, games, law, music or cooking, and search each for the mechanism it uses. One line may look at what is usually done, so that it can be avoided.',
    judge:
      'Record mechanisms: how something works, why it works, and the conditions it needs. A mechanism from another field is worth more than an example from this one.',
    tests: 'idea',
    doubter:
      'Combine the mechanisms found into three to five ideas for this question. For each, say which findings it borrows from and the strongest reason it would fail, then write the search most likely to show that somebody has already done it.',
    sections: [
      { key: 'ideas', title: 'Ideas', brief: 'Each idea in a short paragraph: what it is and the mechanism it borrows.', ours: true },
      { key: 'broken', title: 'What broke', brief: 'The strongest objection to each idea and whether it survives.', ours: true },
      { key: 'exists', title: 'What exists already', brief: 'What the checks for each idea found. Say so when an idea was not checked.' },
      { key: 'try', title: 'The cheapest test', brief: 'How to try the best idea in a day or a week.', ours: true },
    ],
    tables: [{ title: 'Ideas side by side', columns: ['Idea', 'Borrowed from', 'Strongest objection', 'Already done?'] }],
    writer:
      'Offer ideas, not a survey. Say which mechanism each borrows and cite where that mechanism was found. Never call an idea new unless a check for it is listed and found nothing like it; then say "we found nothing like it", not "this is new".',
    // Much of it is ours to weigh, and not every objection to an idea has a page behind it.
    citedAtLeast: 0.5,
  },

  decision: {
    kind: 'decision',
    label: 'Decision',
    blurb: 'Choose between options against criteria set first, and see what would change the answer.',
    sources: ['grounded', 'govuk', 'ons', 'openalex', 'wikipedia', 'feeds', 'hackernews', 'web'],
    planner:
      'Set three to six criteria first, from the question and what they want from it, before looking at any option. Then look for evidence on each option against each criterion, and for options that were not mentioned, including doing nothing.',
    judge:
      'Record facts that bear on a criterion: prices, with a date where one is given, measured results, limits, conditions, and what people regret. Name the option in every finding.',
    tests: 'finding',
    doubter: 'Look for the best case against the option in front: failures, hidden costs, or an account from someone who regretted it.',
    sections: [
      { key: 'criteria', title: 'What matters', brief: 'The criteria as they were set, and why each matters.', ours: true },
      { key: 'options', title: 'The options', brief: 'Each option against the criteria, in words.', ours: true },
      { key: 'choice', title: 'The choice', brief: 'Which one, by how much, and how sure.', ours: true },
      { key: 'change', title: 'What would change it', brief: 'The facts or preferences that would tip it another way.', ours: true },
    ],
    // The columns between these two are the criteria.
    tables: [{ title: 'Options scored', columns: ['Option', 'Overall'] }],
    setsCriteria: true,
    writer:
      'State the criteria, then score every option against every one of them: good, fair, poor or unknown, with a few words of reason. Never add, drop or change a criterion. Use "unknown" where there is no evidence. Recommend one option.',
    citedAtLeast: 0.8,
  },

  evidence: {
    kind: 'evidence',
    label: 'Evidence review',
    blurb: 'What studies show: their type and size, and how strong the evidence is.',
    sources: ['europepmc', 'openalex', 'crossref', 'doaj', 'arxiv'],
    planner:
      'Papers only. Look first for systematic reviews and meta-analyses, then large trials or cohorts, then studies that found no effect. Use the words researchers would put in a title.',
    judge:
      'For every result record the type of study, how many took part, who they were, the size of the effect and its uncertainty, and who paid for it, as far as the page gives them. Put the study type and the number in the finding itself and in its tags. A press account of a study is not a study.',
    tests: 'finding',
    doubter: 'Look for a failed replication, a study that found no effect, a retraction, or a later review that disagrees.',
    sections: [
      { key: 'studies', title: 'The studies', brief: 'What was studied, how, and on how many.' },
      { key: 'strength', title: 'How strong it is', brief: 'High, moderate, low or very low, in words, with the reason.' },
      { key: 'against', title: 'What points the other way', brief: 'Null results, critics and limits.' },
      { key: 'missing', title: 'What nobody has studied', brief: 'Gaps that matter to the question.' },
    ],
    tables: [{ title: 'Studies', columns: ['Study', 'Type', 'Size', 'Result', 'Strength'] }],
    papersOnly: true,
    writer:
      'Say how strong the evidence is in words: high, moderate, low or very low. Weigh by study type and size, not by the number of papers. Say association where a study shows association. Where the list of pages says that only the abstract was read, say so.',
    citedAtLeast: 0.8,
  },

  policy: {
    kind: 'policy',
    label: 'Policy watch',
    blurb: 'Government and Parliament: what changed, when, and who said it.',
    sources: ['govuk', 'parliament', 'legislation', 'ons', 'datagovuk', 'caselaw', 'feeds', 'gdelt', 'wayback', 'web'],
    planner:
      'Start from official sources: the announcement, the bill or regulation, the debate, the figures. Then look for reaction from those affected. Every line should aim at something with a date on it.',
    judge:
      'Record who said or decided what, in what role, on what date, and its status: proposed, consulted on, passed, in force or withdrawn. Do not turn a proposal into a decision.',
    tests: 'finding',
    doubter: 'Look for a later amendment, a withdrawal, an official correction, or a body that disputes the figure.',
    sections: [
      { key: 'position', title: 'Where it stands', brief: 'The position today, with its status.' },
      { key: 'changed', title: 'What changed', brief: 'In date order, latest first.' },
      { key: 'said', title: 'Who said what', brief: 'By name, role and date.' },
      { key: 'next', title: 'What comes next', brief: 'Dates that are fixed, and steps with no date.' },
    ],
    tables: [{ title: 'Timeline', columns: ['Date', 'What happened', 'Who', 'Status'] }],
    writer:
      'Give the date and the official source for every step. Keep what was announced apart from what is in force. Report positions without taking a side.',
    citedAtLeast: 0.8,
  },

  organisation: {
    kind: 'organisation',
    label: 'Organisation',
    blurb: 'Who they are and what they do, from public records.',
    sources: ['govuk', 'wikipedia', 'grounded', 'parliament', 'caselaw', 'datagovuk', 'feeds', 'gdelt', 'wayback', 'web'],
    planner:
      'Look for what the organisation is, who runs it, what it does, how it is paid for, and what others say of it. Use its own site and public records. People only in public roles, such as a chair or a minister. Never search for a private individual, a home address, a family or an ordinary member of staff.',
    judge:
      'Record legal form, purpose, dates, leaders by public role, funding, decisions, disputes and rulings. Leave out private individuals and anything about a person beyond the public role they hold.',
    tests: 'finding',
    doubter: 'Look for an independent record that differs from what the organisation says about itself.',
    sections: [
      { key: 'who', title: 'Who they are', brief: 'Legal form, size and purpose.' },
      { key: 'does', title: 'What they do', brief: 'What it does in practice, not its slogans.' },
      { key: 'run', title: 'Who runs it and who pays', brief: 'People by public role, and where the money comes from.' },
      { key: 'record', title: 'Their record', brief: 'What went well, disputes and rulings, with dates.' },
    ],
    tables: [{ title: 'Timeline', columns: ['Date', 'What happened'] }],
    publicRolesOnly: true,
    writer:
      'Keep what the organisation says about itself apart from what others report. Name people only in their public role. Leave out anything about a private individual, even if a finding mentions it.',
    citedAtLeast: 0.8,
  },

  learning: {
    kind: 'learning',
    label: 'Learning',
    blurb: 'Get good at something: an ordered path with the best material at each step.',
    sources: ['openlibrary', 'wikipedia', 'stackexchange', 'github', 'hackernews', 'arxiv', 'grounded', 'web'],
    planner:
      'Work out what someone must be able to do first, second and third. For each stage look for the material that experienced people recommend, something to practise on, and the mistakes beginners make.',
    judge:
      'Record what a piece of material teaches, what it expects you to know already, who recommends it and why, how long it takes and what it costs. Record common mistakes and signs that someone is ready to move on.',
    tests: 'finding',
    doubter: 'Look for people who found this material poor, out of date or too hard, and what they used instead.',
    sections: [
      { key: 'start', title: 'Where to start', brief: 'What you need first, and what you can skip.' },
      { key: 'path', title: 'The path', brief: 'A numbered list in order; one best thing at each step and why that one.' },
      { key: 'practice', title: 'What to practise', brief: 'Something to do at each step, not only to read.' },
      { key: 'traps', title: 'Common mistakes', brief: 'What holds people back and how to notice it.' },
    ],
    tables: [{ title: 'The path at a glance', columns: ['Step', 'You learn', 'Best material', 'Move on when'] }],
    writer:
      'Give an order and stick to it. Recommend one main thing at each step, not a list. Say when you know of it only from others\u2019 recommendations.',
    citedAtLeast: 0.8,
  },
};

export const recipeFor = (kind: ResearchKind): Recipe => RECIPES[kind] ?? RECIPES.knowledge;
