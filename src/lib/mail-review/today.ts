const london = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' });
/** The day it is for the owner, as YYYY-MM-DD. */
export const ownerTodayIso = (now: Date): string => london.format(now);
