// What the one list keeps for itself: his own to-dos, and what he has put off.
// Everything else on it belongs to something that already stores it. PURE; the
// row is read and written by ./needs-state.server.

/** Where the list is managed: SR-Drive's Needs attention. */
export const NEEDS_HREF = '/drive?tab=attention';

export interface Todo {
  id: string;
  text: string;
  /** YYYY-MM-DD */
  due: string | null;
  at: string;
  doneAt: string | null;
}

export interface NeedsState {
  todos: Todo[];
  /** Item id to the day it comes back. */
  later: Record<string, string>;
}

export const TODO_MAX = 300;
/** Done ones are kept a while so that a slip can be undone. */
const KEEP_DONE_DAYS = 30;
const OPEN_MAX = 200;
const DAY = 86_400_000;
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A real day, not only the shape of one. */
export function isDay(v: unknown): v is string {
  if (typeof v !== 'string' || !ISO_DAY.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v;
}

/** His day, whatever the server's clock is set to. */
export const londonDay = (d: Date): string => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/London' });
export const dayAfter = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
export const daysTo = (day: string, now: Date): number => Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${londonDay(now)}T00:00:00Z`)) / DAY);

export function readState(raw: unknown): NeedsState {
  const r = (raw && typeof raw === 'object' ? raw : {}) as { todos?: unknown; later?: unknown };
  const todos = (Array.isArray(r.todos) ? r.todos : []).flatMap((x): Todo[] => {
    const t = (x && typeof x === 'object' ? x : {}) as Partial<Todo>;
    if (typeof t.id !== 'string' || typeof t.text !== 'string' || !t.text.trim() || typeof t.at !== 'string') return [];
    return [{ id: t.id, text: t.text, due: isDay(t.due) ? t.due : null, at: t.at, doneAt: typeof t.doneAt === 'string' ? t.doneAt : null }];
  });
  const later = r.later && typeof r.later === 'object' ? Object.fromEntries(Object.entries(r.later as Record<string, unknown>).filter((e): e is [string, string] => isDay(e[1]))) : {};
  return { todos, later };
}

/** Without what no longer matters: long-done to-dos, and put-offs whose day has come. */
export function tidy(s: NeedsState, now: Date): NeedsState {
  const today = londonDay(now);
  return {
    todos: s.todos.filter((t) => !t.doneAt || now.getTime() - Date.parse(t.doneAt) < KEEP_DONE_DAYS * DAY),
    later: Object.fromEntries(Object.entries(s.later).filter(([, until]) => until > today)),
  };
}

const plain = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

/** The same thing asked for twice is one to-do; a new date for it moves it. */
export function addTodo(s: NeedsState, t: { id: string; text: string; due: string | null }, now: Date): { state: NeedsState; todo: Todo; isNew: boolean } {
  const text = t.text.replace(/\s+/g, ' ').trim().slice(0, TODO_MAX);
  const same = s.todos.find((x) => !x.doneAt && plain(x.text) === plain(text));
  if (same) {
    const todo = { ...same, due: t.due ?? same.due };
    return { state: { ...s, todos: s.todos.map((x) => (x.id === same.id ? todo : x)) }, todo, isNew: false };
  }
  if (s.todos.filter((x) => !x.doneAt).length >= OPEN_MAX) throw new Error(`There are ${OPEN_MAX} to-dos on the list already.`);
  const todo: Todo = { id: t.id, text, due: t.due, at: now.toISOString(), doneAt: null };
  return { state: { ...s, todos: [...s.todos, todo] }, todo, isNew: true };
}

/** When "Not now" brings it back: a week on, or the day before it is due if that is sooner. Never today. */
export function backOn(due: string | null, now: Date): string {
  const today = londonDay(now);
  const [week, tomorrow] = [dayAfter(today, 7), dayAfter(today, 1)];
  if (!due || due <= tomorrow) return due ? tomorrow : week;
  const before = dayAfter(due, -1);
  return before < week ? (before > tomorrow ? before : tomorrow) : week;
}
