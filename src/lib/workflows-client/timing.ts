/**
 * When a workflow runs, in plain English: ONE wording for every surface that
 * shows a schedule (the canvas, the iPhone's trigger card, a plan's card on the
 * jkai page). Pure, and kept the same in SR-Main and SR-Workflows.
 *
 * Covers what the ScheduleBuilder writes ("Every day at 08:00", "Every 15
 * minutes") and the shapes the generator also emits. Anything else is quoted
 * verbatim rather than guessed at.
 */

const DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function hhmm(h: string, m: string): string {
  return `${h.padStart(2, '0')}:${m.padStart(2, '0')}`;
}

export function describeCron(expr: string): string {
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) return `On the schedule "${expr.trim()}"`;
  const [m, h, dom, mon, dow] = parts;
  const num = /^\d+$/;

  if (dom === '*' && mon === '*' && dow === '*') {
    if (m === '*' && h === '*') return 'Every minute';
    const everyMin = /^\*\/(\d+)$/.exec(m);
    if (everyMin && h === '*') {
      const n = Number(everyMin[1]);
      return n === 1 ? 'Every minute' : `Every ${n} minutes`;
    }
    const everyHr = /^\*\/(\d+)$/.exec(h);
    if (num.test(m) && everyHr) {
      const n = Number(everyHr[1]);
      const at = m === '0' ? '' : ` at ${m.padStart(2, '0')} past`;
      return n === 1 ? `Every hour${at}` : `Every ${n} hours${at}`;
    }
    if (num.test(m) && h === '*') {
      return m === '0' ? 'Every hour, on the hour' : `Every hour at ${m.padStart(2, '0')} past`;
    }
  }

  const verbatim = `On the schedule "${expr.trim()}"`;
  const at = timeWords(m, h);
  const days = dayWords(dom, mon, dow);
  return at && days ? `${days}${at}` : verbatim;
}

/** " at 08:00 and 18:00", ", every hour from 11:35 to 17:35", or null. */
function timeWords(m: string, h: string): string | null {
  if (!/^\d+$/.test(m)) return null;
  const span = /^(\d+)-(\d+)$/.exec(h);
  if (span) return `, every hour from ${hhmm(span[1], m)} to ${hhmm(span[2], m)}`;
  if (!/^\d+(,\d+)*$/.test(h)) return null;
  const times = h.split(',').map((hour) => hhmm(hour, m));
  return ` at ${times.length === 1 ? times[0] : `${times.slice(0, -1).join(', ')} and ${times[times.length - 1]}`}`;
}

/** "Every weekday", "On day 9 of every month", "On 25 September", or null. */
function dayWords(dom: string, mon: string, dow: string): string | null {
  if (dom !== '*') {
    if (dow !== '*' || !/^\d+$/.test(dom)) return null;
    if (mon === '*') return `On day ${dom} of every month`;
    const month = MONTHS[Number(mon) - 1];
    return /^\d+$/.test(mon) && month ? `On ${dom} ${month}` : null;
  }
  if (mon !== '*') return null;
  if (dow === '*') return 'Every day';
  if (dow === '1-5') return 'Every weekday';
  if (dow === '0,6' || dow === '6,0' || dow === '6,7') return 'Every weekend';
  if (!/^\d(,\d)*$/.test(dow)) return null;
  const unique = [...new Set(dow.split(',').map((d) => Number(d) % 7))].sort((a, b) => a - b);
  return unique.length === 7 ? 'Every day' : `Every ${unique.map((d) => DOW[d]).join(', ')}`;
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** A trigger, a schedule row or the `config` of either. Older rows say `cron` where newer ones say `expression`. */
export function timingWords(raw: unknown): string {
  const t = obj(raw);
  const cfg = { ...obj(t.config), ...t };
  const cron = [cfg.cron, cfg.expression].find((v): v is string => typeof v === 'string' && !!v.trim());
  const off = t.enabled === false ? ' (switched off)' : '';
  if (cron) return `${describeCron(cron)}${typeof cfg.until === 'string' && cfg.until ? ` until ${cfg.until.replace('T', ' ').slice(0, 16)}` : ''}${off}`;
  if (typeof cfg.eventType === 'string' && cfg.eventType) return `When ${cfg.eventType} happens${off}`;
  if (cfg.type === 'webhook' || cfg.kind === 'webhook') return `When its web address is called${off}`;
  return `Only when it is started by hand${off}`;
}
