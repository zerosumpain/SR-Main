/** Scores a saved result again by today's rules. No model, no database. Run through `run.mjs rescore`. */
import { readFileSync } from 'node:fs';
import { CASES } from './cases';
import { rescore, type Saved } from './score';

const result = JSON.parse(readFileSync(process.argv[2], 'utf8')) as { cases: Saved[] };
const cases = result.cases.map((saved) => {
  const c = CASES.find((x) => x.id === saved.id);
  if (!c) throw new Error(`No such question now: ${saved.id}`);
  return { ...saved, score: rescore(c, saved) };
});
process.stdout.write(JSON.stringify(cases));
