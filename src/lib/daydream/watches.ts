// src/lib/daydream/watches.ts
//
// How often a watch looks, in words instead of cron. PURE.

/** The choices offered when he adds one. Null leaves it to jkai, which reads "each morning" out of the sentence. */
export const HOW_OFTEN: { id: string; label: string; cron: string | null }[] = [
  { id: 'auto', label: 'Work it out from what I wrote', cron: null },
  { id: 'hourly', label: 'Every hour', cron: '0 * * * *' },
  { id: 'six', label: 'Every six hours', cron: '0 */6 * * *' },
  { id: 'morning', label: 'Every morning at 08:00', cron: '0 8 * * *' },
  { id: 'weekly', label: 'Every Monday at 08:00', cron: '0 8 * * 1' },
];

/** Which of the two the box should start on. */
export type AddKind = 'buy' | 'other';

/**
 * A link or a price reads as something to buy, unless the price is a rent
 * ("£2,000 a month"), which is something to look out for. He can always change
 * it; no model is asked.
 */
export function guessKind(text: string): AddKind {
  if (/https?:\/\/\S+|\bwww\.\S+\.\S+/i.test(text)) return 'buy';
  const rent = /£\s?\d[\d,.]*k?\s*(?:a|per|each|\/)\s*(?:month|week)\b|£\s?\d[\d,.]*\s*(?:pcm|pw)\b/i;
  if (rent.test(text)) return 'other';
  return /£\s?\d/.test(text) ? 'buy' : 'other';
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const two = (n: string) => n.padStart(2, '0');
const num = (s: string) => /^\d{1,2}$/.test(s);

/** "Every six hours" for a six-hourly schedule. A schedule with no plain name says only that it has one. */
export function howOften(cron: string): string {
  const [min, hour, dom, month, dow, ...rest] = cron.trim().split(/\s+/);
  const odd = 'On its own schedule';
  if (dow === undefined || rest.length || month !== '*') return odd;
  const everyDay = dom === '*' && dow === '*';
  const mins = /^\*\/(\d+)$/.exec(min);
  if (mins && hour === '*' && everyDay) return `Every ${mins[1]} minutes`;
  if (!num(min)) return odd;
  if (hour === '*' && everyDay) return 'Every hour';
  const hours = /^\*\/(\d+)$/.exec(hour);
  if (hours && everyDay) return hours[1] === '1' ? 'Every hour' : hours[1] === '24' ? 'Every day' : `Every ${hours[1] === '6' ? 'six' : hours[1]} hours`;
  const at = hour.split(',').every(num) ? hour.split(',').map((h) => `${two(h)}:${two(min)}`).join(' and ') : null;
  if (!at) return odd;
  if (everyDay) return `Every day at ${at}`;
  if (dom === '*' && dow === '1-5') return `Weekdays at ${at}`;
  if (dom === '*' && /^[0-7]$/.test(dow)) return `Every ${DAYS[Number(dow)]} at ${at}`;
  return odd;
}
