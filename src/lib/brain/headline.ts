// src/lib/brain/headline.ts
//
// One honest sentence or two from the counts. PURE.

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const number = (n: number) => WORDS[n] ?? String(n);
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const things = (n: number) => capital(`${number(n)} ${n === 1 ? 'thing' : 'things'}`);

/** `needs` is null when the one list could not be read: then nothing is claimed about it. */
export function headline(o: { needs: number | null; running: number; held: boolean }): string {
  const needs = o.needs === null ? null : o.needs === 0 ? 'Nothing needs you.' : `${things(o.needs)} ${o.needs === 1 ? 'needs' : 'need'} you.`;
  if (o.held) return o.needs ? `Everything is on hold. ${needs}` : 'Everything is on hold.';
  const looked = o.running ? `${things(o.running)} ${o.running === 1 ? 'is' : 'are'} being looked at.` : null;
  if (needs === null) return looked ?? 'Nothing is being looked at just now.';
  if (!o.running) return needs;
  return `${needs} ${o.needs ? 'The rest is moving.' : looked}`;
}

export function factoryHeadline(o: { stuck: number; held: boolean }): string {
  const stuck = o.stuck ? `${capital(number(o.stuck))} ${o.stuck === 1 ? 'part is' : 'parts are'} stuck.` : null;
  if (o.held) return stuck ? `On hold. ${stuck}` : 'On hold.';
  return stuck ?? 'Everything is flowing.';
}
