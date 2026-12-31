/**
 * Is this sentence the writer's own judgement, or an admission that nothing is
 * known, rather than a claim about the world? PURE.
 *
 * A small closed set of shapes. Whatever fits none of them needs a source, and
 * so does one that fits but carries a figure, a reason or a second statement:
 * better a harmless sentence marked than an invented fact let by.
 */

/** Where a second claim gets in: a figure, a reason, an aside, a contrast, a reputation, or something that happened. */
const CARRIES = [
  /\d|[£$€%:;–—]|\b(?:two|three|four|five|six|seven|eight|nine|ten|hundreds?|thousands?|millions?|half|quarter|twice|double)\b/i,
  /\b(?:because|since|although|though|while|whereas|given that|despite|which|whose|who|but|yet|however|for (?:its|their|his|her)|proven|known|famous)\b/i,
  /,\s+(?:as|the|an?|it|they|this|these|that|there|he|she|we|so)\b/i,
  // "the pump that poisoned", "heaters banned": past, unless it only describes.
  /\b(?!(?:expected|unverified|matched|required|needed|limited|buried|listed|combined|shared|stored|measured|fixed|unused|heated|shed)\b)\p{L}+[^\P{L}e]ed\b|\b(?:fell|rose|grew|lost|won|sold|broke|died|caught|stole|hid)\b/iu,
];
const carriesMore = (s: string) => CARRIES.some((re) => re.test(s));
/** A verb that states something. */
const STATES = /\b(?:is|are|was|were|has|have|had|does|did|do|will|would|can|cannot|could|may|might|must|should|shall)\b|n['’]t\b/i;
/** After these the words suppose, and do not state. */
const SUPPOSES = /\b(?:if|unless|until|whether)\b|\bnot (?:an? )?(?:proof|promise|guarantee) that\b/i;
/** A name after the first words, or "that" but for "by that rule": somebody or something is being described. */
const DESCRIBES = /(?<=\p{Ll}[,\s]+(?:\p{Ll}+\s+)*)\p{Lu}|(?<!\b(?:by|for|with|on|of|in|at)\s)\bthat\b/u;
const statesNothing = (s: string) => {
  const [head] = s.split(SUPPOSES);
  return !carriesMore(s) && !STATES.test(head) && !DESCRIBES.test(head);
};

type Shape = [begins: RegExp, rest: (s: string) => boolean];
const ends = (s: string) => !s;
const topic = (s: string) => !/\bthat\b/i.test(s) && statesNothing(s);

/** Wherever they stand. "No evidence that ..." is not here: it says something of the world. */
const ANYWHERE: Shape[] = [
  [/^(?:choose|prefer|pick (?:the|an?|this|one))\b(?! that\b)/i, statesNothing],
  [/^(?:(?:my|our)(?: \w+)?|the (?:provisional|tentative|overall|final)) (?:choice|pick|preference|recommendation) (?:is|would be|remains)\b(?! that\b)/i, statesNothing],
  [/^I (?:would |provisionally |tentatively )*(?:recommend|choose|prefer|suggest|pick)\b(?! that\b)/i, statesNothing],
  [/^there (?:is|was) no (?:direct |clear )?(?:evidence|information|data)(?: here)? (?:about|on)\b/i, topic],
  [/^there is no basis for an? (?:\w+ ){0,3}(?:margin|score|ranking|estimate|comparison)\b/i, topic],
  [/^no evidence (?:addresses|covers|bears on)\b/i, topic],
  [/^nothing (?:here )?was (?:run|tested|tried)(?: or (?:run|tested|tried))?(?: here)?$/i, ends],
  [/^(?:the|this|that) [\w’' -]{0,60}\b(?:idea|combination) was not checked(?: elsewhere| yet)?$/i, ends],
  [/^(?:for [^,;:]{1,80}, )?(?:the checks? (?:found|reports?|says?):? )?["“]?(?:we found )?nothing like it["”]?$/i, ends],
  [/^this (?:answer|assessment|summary|review) (?:uses|rests on|draws on|is based on) only\b/i, statesNothing],
  [/^only (?:the )?(?:findings|pages|abstracts?)(?: and page details)? (?:was|were) (?:read|available)\b/i, statesNothing],
  [/^(?:the |these )?(?:pages?|sources?|studies|findings|evidence|material|papers)(?: read| found| here)? (?:do|does|did) not (?:say|state|show|establish|settle) (?:whether|which|what|how|who|when|why)\b/i, (s) => !carriesMore(s)],
];

/** Only under a heading where the writer is asked for its own weighing (`ours` in kinds.ts): elsewhere "Keep the wound dry" is advice from a page. */
const IN_OUR_SECTIONS: Shape[] = [
  [/^(?:keep|treat|compare|provide|minimi[sz]e|maximi[sz]e|meet|avoid|decide|consider|confirm|allocate|do not|don['’]t)\b(?! that\b)/i, statesNothing],
  // Nouns too ("Share prices fell"), so only with a word after them that a noun would not have.
  [/^(?:use|fit|combine|test|try|share|store|measure|record|check|run|weigh|limit|repeat|build|install) (?:the|an?|this|these|those|it|them|your)\b/i, statesNothing],
  [/^start (?:with|by|at)\b/i, statesNothing],
  [/^this (?:determines|decides|weighs|covers(?! (?:the|all|every|its|most)\b))\b/i, statesNothing],
  [/^(?:this|these|that|those)(?: figures| points| facts)? supports? (?:considering|choosing|trying|testing)\b/i, statesNothing],
  [/^the [\w -]{0,40}\b(?:estimate|figure|price|result)s? (?:do|does) not settle\b/i, statesNothing],
  [/^(?:neither|either|both|the|this) (?:\w+ )?(?:options?|ideas?) should (?:not )?be (?:chosen|selected|used|tried)\b/i, statesNothing],
  // "The strongest objection is that ..." states something. This names a worry.
  [/^the (?:strongest|main) (?:objection|risk|weakness) (?:is|would be) an?\b/i, (s) => !carriesMore(s)],
];
/** The same, but the shape is at the end. */
const LEFT_OPEN = /^(.{3,120}?) (?:(?:still )?needs? (?:checking|measuring|confirming)|(?:is|are|remains?) (?:still )?(?:unknown|unclear|not (?:known|established)))(?: without (.+))?$/i;

/** `ours`: it stands where the writer was asked for its own weighing. */
export function isJudgement(sentence: string, ours: boolean): boolean {
  // "**Comfort: unknown.** There is no evidence about it." The label must say nothing much itself.
  const label = /^\*\*([^*]+)\*\*:?\s+(?=\S)/.exec(sentence);
  if (label && (/\d/.test(label[1]) || ((label[1].match(/[\p{L}]+/gu) ?? []).length > 4 && !(ours && /:.*\b(?:good|fair|poor|unknown)\b/i.test(label[1]))))) return false;
  const s = sentence
    .slice(label?.[0].length ?? 0)
    .replace(/[*_`]+/g, '')
    .replace(/[.!\s]+(["”]?)$/, '$1')
    .replace(/^(?:for now|so|instead|then|overall),?\s+/i, '')
    .trim();
  const fits = ([begins, rest]: Shape) => {
    const m = begins.exec(s);
    return !!m && rest(s.slice(m[0].length));
  };
  if (ANYWHERE.some(fits)) return true;
  if (!ours) return false;
  const open = LEFT_OPEN.exec(s);
  return IN_OUR_SECTIONS.some(fits) || (!!open && statesNothing(open[1]) && statesNothing(open[2] ?? ''));
}
