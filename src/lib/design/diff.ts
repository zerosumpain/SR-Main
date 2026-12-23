/**
 * What is different between two designs, line by line and in plain words:
 * "Projects · Headings and big numbers: as designed → 110%". The publish
 * list, the history and the versions all read from this, and each line can
 * put its own part back.
 */
import { GRID_TOKENS, defaultAt, formatSlider, sliderValue } from './controls';
import { emptyLayer, normaliseStudio, type GridToken, type Scope, type StudioSettings, type ThemeLayer } from './model';
import { SETTINGS, settingName, type SectionId } from './settings';
import { PALETTE_KEYS, SCHEMES } from './themes';
import type { LayoutName } from '$lib/layout/layouts';

export interface Change {
  key: string;
  /** Where it applies: "Every page", or the name of a part of the site. */
  where: string;
  label: string;
  /** What it was, and what it is now. */
  from: string;
  to: string;
  /** Hex colours to draw beside the words. */
  colours?: [string, string];
  /** The section whose controls set it. */
  section: SectionId;
  /** Put this one line back to what it was, in `s`. */
  revert: (s: StudioSettings) => void;
}
export interface Names {
  scope: (sc: Pick<Scope, 'route' | 'exact'>) => string;
  page: (route: string) => string;
  layout: (name: LayoutName) => string;
}
export const EVERY_PAGE = 'Every page';

const id = (sc: Pick<Scope, 'route' | 'exact'>) => `${sc.exact ? '=' : ''}${sc.route}`;
const scopeOf = (s: StudioSettings, key: string) => s.scopes.find((x) => id(x) === key);

/**
 * A design with nothing in it that is only said: a sitewide value set by hand
 * to what the original has is no change, and lists are in one order. Grid
 * tokens are left: a gap that grows with the screen is not the same as the
 * number its slider rests on.
 */
export function bare(raw: StudioSettings): StudioSettings {
  const s = normaliseStudio(raw);
  const { scheme } = s;
  for (const x of SETTINGS) if (!x.id.startsWith('--') && x.read(s) === x.stock) x.write(s, undefined);
  if (scheme) s.scheme = scheme;
  if (s.mode === 'night') delete s.mode;
  s.scopes.sort((a, b) => (id(a) < id(b) ? -1 : 1));
  s.pageLayouts = Object.fromEntries(Object.entries(s.pageLayouts).sort(([a], [b]) => (a < b ? -1 : 1)));
  return s;
}
/** Two designs with the same one of these look the same. The scheme's name is only a label. */
export const lookOf = (s: StudioSettings): string => {
  const { scheme: _name, updatedAt: _when, ...rest } = bare(s);
  return JSON.stringify({ ...rest, scopes: rest.scopes.map(({ scheme: _own, ...sc }) => sc) });
};

/** Everything a colour scheme sets, as one value to compare, whatever order it was stored in. */
const schemeOf = (l: ThemeLayer) =>
  JSON.stringify((['day', 'night'] as const).map((g) => [...PALETTE_KEYS.map((k) => l.palette[g]?.[k] ?? 0), l.accent[g] ?? 0, l.second[g] ?? 0]));
/** The colours of the sitewide layer without the ones that are the original's. */
const bareColours = (l: ThemeLayer): ThemeLayer => bare({ ...normaliseStudio({}), palette: l.palette, accent: l.accent, second: l.second });
const isSchemeSetting = (settingId: string) => /^(palette|accent|second)\./.test(settingId);
const schemeName = (l: ThemeLayer, site: boolean) =>
  SCHEMES.find((x) => x.id === l.scheme)?.name ?? (schemeOf(l) === schemeOf(emptyLayer()) ? (site ? SCHEMES[0].name : 'the same as the rest of the site') : 'your own colours');

function layerChanges(from: ThemeLayer, to: ThemeLayer, where: string, key: string, at: (s: StudioSettings) => ThemeLayer, tidy: (l: ThemeLayer) => ThemeLayer = (l) => l): Change[] {
  const site = where === EVERY_PAGE;
  const out: Change[] = [];
  // A scheme moves fourteen colours at once: one line says it.
  const whole = from.scheme !== to.scheme && schemeOf(from) !== schemeOf(to) && (!!to.scheme || schemeOf(to) === schemeOf(emptyLayer()));
  if (whole)
    out.push({
      key: `${key}|scheme`, where, label: 'Colour scheme', from: schemeName(from, site), to: schemeName(to, site), section: 'looks',
      revert: (s) => {
        const l = at(s);
        const f = structuredClone({ palette: from.palette, accent: from.accent, second: from.second });
        Object.assign(l, f);
        if (from.scheme) l.scheme = from.scheme;
        else delete l.scheme;
      },
    });
  for (const s of SETTINGS) {
    if (whole && isSchemeSetting(s.id)) continue;
    const a = s.read(from);
    const b = s.read(to);
    if (a === b) continue;
    // Each part has an opening colour of its own to go back to ($lib/design/grounds).
    const none = site || s.id === 'ground' ? s.say(s.stock) : 'the same as the rest of the site';
    out.push({
      key: `${key}|${s.id}`, where, label: settingName(s), section: s.section,
      from: a === undefined ? none : s.say(a),
      to: b === undefined ? none : s.say(b),
      ...(s.kind === 'colour' && (a || b || s.stock) ? { colours: [String(a ?? s.stock), String(b ?? s.stock)] as [string, string] } : {}),
      revert: (st) => {
        const l = at(st);
        s.write(l, a);
        // The last colour put back makes it the scheme it was again.
        if (isSchemeSetting(s.id) && from.scheme && schemeOf(tidy(l)) === schemeOf(from)) l.scheme = from.scheme;
      },
    });
  }
  return out;
}

/** Every difference from `a` to `b`. */
export function diffStudio(a: StudioSettings, b: StudioSettings, names: Names): Change[] {
  const from = bare(a);
  const to = bare(b);
  const out = layerChanges(from, to, EVERY_PAGE, 'site', (s) => s, bareColours);

  if ((from.mode ?? 'night') !== (to.mode ?? 'night'))
    out.push({
      key: 'mode', where: EVERY_PAGE, label: 'First visit', section: 'looks',
      from: from.mode === 'day' ? 'Light' : 'Dark',
      to: to.mode === 'day' ? 'Light' : 'Dark',
      revert: (s) => (from.mode ? (s.mode = from.mode) : delete s.mode),
    });

  for (const key of new Set([...from.scopes, ...to.scopes].map(id))) {
    const was = scopeOf(from, key);
    const is = scopeOf(to, key);
    const where = names.scope((is ?? was)!);
    out.push(
      ...layerChanges(was ?? emptyLayer(), is ?? emptyLayer(), where, key, (s) => {
        let sc = scopeOf(s, key);
        if (!sc) {
          sc = { ...emptyLayer(), route: (is ?? was)!.route, exact: (is ?? was)!.exact };
          s.scopes.push(sc);
          // Through the list, so a reactive list hands back its own copy.
          sc = scopeOf(s, key)!;
        }
        return sc;
      }),
    );
  }

  for (const layout of new Set([...Object.keys(from.layoutTokens), ...Object.keys(to.layoutTokens)] as LayoutName[]))
    for (const t of GRID_TOKENS) {
      const name = t.name as GridToken;
      const x = from.layoutTokens[layout]?.[name];
      const y = to.layoutTokens[layout]?.[name];
      if (x === y) continue;
      const say = (v: string | undefined) => (v === undefined ? 'the same as every page' : formatSlider(t, sliderValue(t, v) ?? defaultAt(t)));
      out.push({
        key: `${layout}|${name}`, where: `${names.layout(layout)} pages`, label: t.label, section: 'space', from: say(x), to: say(y),
        revert: (s) => {
          const next = { ...(s.layoutTokens[layout] ?? {}) };
          if (x === undefined) delete next[name];
          else next[name] = x;
          if (Object.keys(next).length) s.layoutTokens[layout] = next;
          else delete s.layoutTokens[layout];
        },
      });
    }

  for (const route of new Set([...Object.keys(from.pageLayouts), ...Object.keys(to.pageLayouts)])) {
    const x = from.pageLayouts[route];
    const y = to.pageLayouts[route];
    if (x === y) continue;
    const say = (l: LayoutName | undefined) => (l ? names.layout(l) : 'its usual layout');
    out.push({
      key: `layout|${route}`, where: names.page(route), label: 'Page layout', section: 'layout', from: say(x), to: say(y),
      revert: (s) => (x ? (s.pageLayouts[route] = x) : delete s.pageLayouts[route]),
    });
  }
  return out;
}

/** The first few changes in one line: "Headings 100% to 110%; Corners Square to Soft; and 3 more". */
export function sayChanges(changes: Change[], most = 3): string {
  if (!changes.length) return 'Nothing changed';
  const one = (c: Change) => `${c.where === EVERY_PAGE ? '' : `${c.where}: `}${c.label} ${lower(c.from)} to ${lower(c.to)}`;
  const rest = changes.length - most;
  return changes.slice(0, most).map(one).join('; ') + (rest > 0 ? `; and ${rest} more` : '');
}
/** Mid-sentence, a plain word starts small; a name, a code or capitals do not. */
const lower = (s: string) => (/^(As|The|Same|None|Square|Pill|Normal|Regular|Grows)\b/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
