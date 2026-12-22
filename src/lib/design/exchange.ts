/**
 * Taking a design out of the studio and bringing one in.
 *
 *  - the studio file: the settings themselves, everything kept;
 *  - design tokens: the design of one page in the W3C design-token shape
 *    ($type, $value), for another tool. Coming back in, the names it knows are
 *    used and the rest are listed;
 *  - CSS: what the site itself would load.
 *
 * Nothing imported is trusted: a studio file goes through `normaliseStudio`
 * and a token through the check its own setting makes, and both land in the
 * draft.
 */
import { studioSheet } from './css';
import { isHex, normaliseStudio, resolveLayer, type StudioSettings } from './model';
import { SETTINGS, putSetting, type Setting, type SettingValue } from './settings';
import { PALETTE_KEYS, SCHEMES, STOCK_PALETTE, fontById } from './themes';

const KIND = 'sr-design-studio/settings';
/** Bigger than any design: a file dropped by mistake. */
const MOST = 1_000_000;

export function studioFile(s: StudioSettings, name?: string): string {
  return JSON.stringify({ kind: KIND, version: 1, ...(name ? { name } : {}), settings: normaliseStudio(s) }, null, 2) + '\n';
}

export const cssFile = (s: StudioSettings, routeId: string, path: string) =>
  `/* strangeramblings.com, the design of ${path.replace(/[^\w\-/[\]().@]/g, '')} */\n${studioSheet(normaliseStudio(s), routeId, path) || '/* The original design: nothing is changed. */'}\n`;

// ——— design tokens ————————————————————————————————————————————————————————

type Token = { $type: string; $value: unknown; $description?: string };
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Where a setting sits in the token file: `color.dark.page`, `font.family.headline`. */
export function tokenPath(s: Setting): string[] {
  if (s.kind === 'colour') return s.ground ? ['color', s.ground === 'night' ? 'dark' : 'light', slug(s.label)] : ['color', slug(s.label)];
  if (s.id.startsWith('face.')) return ['font', 'family', { display: 'headline', body: 'text', mono: 'code' }[s.id.slice(5)] ?? s.id];
  if (s.id.startsWith('--')) return ['layout', s.id.slice(2)];
  return [s.section === 'type' ? 'font' : s.section, slug(s.label)];
}
const isLength = (s: Setting) => s.kind === 'range' && (/px$/.test(s.say(s.max)) || ['buttonCorners'].includes(s.id));

function tokenOf(s: Setting, v: SettingValue): Token {
  if (s.kind === 'colour') return { $type: 'color', $value: v };
  if (s.id.startsWith('face.')) return { $type: 'fontFamily', $value: (fontById(String(v))?.stack ?? String(v)).split(',').map((x) => x.replace(/['"]/g, '').trim()) };
  if (s.id === 'weight' || s.id === 'bodyWeight') return { $type: 'fontWeight', $value: v };
  if (isLength(s)) return { $type: 'dimension', $value: { value: v, unit: 'px' } };
  if (s.kind === 'range') return { $type: 'number', $value: v, $description: s.say(v) };
  return { $type: 'string', $value: v, $description: s.say(v) };
}

/** The whole design of one page, stock values included, as design tokens. */
export function tokensFile(s: StudioSettings, routeId: string, path: string): string {
  const l = resolveLayer(normaliseStudio(s), routeId, path);
  const out: Record<string, unknown> = { $description: `The design of ${path} on strangeramblings.com` };
  for (const st of SETTINGS) {
    const v = st.read(l) ?? st.stock;
    if (v === '') continue;
    const at = tokenPath(st);
    let o = out;
    for (const k of at.slice(0, -1)) o = (o[k] ??= {}) as Record<string, unknown>;
    o[at.at(-1)!] = tokenOf(st, v);
  }
  return JSON.stringify(out, null, 2) + '\n';
}

/** Names other tools use for the same thing. */
const ALSO: Record<string, string> = { background: 'page', bg: 'page', ground: 'page', surface: 'cards-and-panels', card: 'cards-and-panels', foreground: 'text-and-lines', text: 'text-and-lines', ink: 'text-and-lines', accent: 'highlight-colour', primary: 'highlight-colour', secondary: 'second-colour', success: 'good', danger: 'error', night: 'dark', day: 'light', colour: 'color', colors: 'color' };
const known = new Map(SETTINGS.map((s) => [tokenPath(s).join('.'), s]));

function* leaves(o: unknown, at: string[] = [], depth = 0): Generator<[string[], unknown]> {
  if (!o || typeof o !== 'object' || Array.isArray(o) || depth > 8) return;
  const r = o as Record<string, unknown>;
  if ('$value' in r) {
    yield [at, r.$value];
    return;
  }
  for (const [k, v] of Object.entries(r)) if (!k.startsWith('$')) yield* leaves(v, [...at, k], depth + 1);
}

/** A token's value as this setting holds it, or undefined if it is not one it can take. */
export function valueFor(s: Setting, raw: unknown): SettingValue | undefined {
  if (s.kind === 'colour') {
    const hex = typeof raw === 'string' ? raw.trim() : (raw as { hex?: unknown } | null)?.hex;
    if (isHex(hex)) return hex.toLowerCase();
    // `#rgb`, as people write it.
    return typeof hex === 'string' && /^#[0-9a-f]{3}$/i.test(hex) ? `#${[...hex.slice(1)].map((c) => c + c).join('')}`.toLowerCase() : undefined;
  }
  if (s.kind === 'choice') {
    const first = String(Array.isArray(raw) ? raw[0] : raw).split(',')[0].replace(/['"]/g, '').trim().toLowerCase();
    const face = s.id.startsWith('face.');
    return s.options.find((o) => o.value.toLowerCase() === first || o.name.toLowerCase() === first || (face && fontById(o.value)?.stack.split(',')[0].replace(/['"]/g, '').toLowerCase() === first))?.value;
  }
  let v = raw;
  if (raw && typeof raw === 'object' && 'value' in raw) {
    const d = raw as { value: unknown; unit?: unknown };
    if (d.unit !== undefined && d.unit !== 'px') return undefined;
    v = d.value;
  }
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^-?[\d.]+(px|%)?$/.test(v.trim()) ? parseFloat(v) : NaN;
  if (!Number.isFinite(n) || n < s.min || n > s.max) return undefined;
  return n;
}

// ——— coming in ————————————————————————————————————————————————————————————

type Raw = Record<string, unknown>;
/** Said by the file about itself, or an older name for something that was kept. */
const NOT_VALUES = new Set(['v', 'updatedAt', 'scheme', 'pageAccents', '--layout-tile-min']);
/** Values in a studio file that did not come through the check: out of range, or no setting of the studio's. */
function dropped(raw: Raw, kept: object, at = ''): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(raw)) {
    if (NOT_VALUES.has(k) || v === null || out.length > 200) continue;
    const got = (kept as Raw)[k];
    if (k === 'scopes' && Array.isArray(v)) {
      for (const sc of v as (Raw | null)[]) {
        const same = (got as Raw[]).find((x) => x.route === sc?.route && x.exact === (sc?.exact === true));
        out.push(...(same ? dropped(sc!, same, `${sc!.route} `) : [String(sc?.route ?? 'a part with no address')]));
      }
    } else if (typeof v === 'object') out.push(...dropped(v as Raw, (got ?? {}) as Raw, `${at}${k}.`));
    // 100% of the original says nothing, so it is not kept.
    else if (got === undefined && v !== 1) out.push(`${at}${k}`);
  }
  return out;
}

export type Imported =
  | { ok: true; settings: StudioSettings; what: string; used: number; ignored: string[] }
  | { ok: false; error: string };

/**
 * Read a file. A studio file (or a "Make permanent" file) replaces the draft;
 * design tokens are laid over `onto`, on every page.
 */
export function importDesign(text: string, onto: StudioSettings): Imported {
  if (!text.trim()) return { ok: false, error: 'There is nothing in it.' };
  if (text.length > MOST) return { ok: false, error: 'That file is too big to be a design.' };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'That is not a studio file or a design-token file: it is not JSON.' };
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'That is not a studio file or a design-token file.' };
  const r = raw as Record<string, unknown>;
  if (typeof r.kind === 'string' && r.kind.startsWith('sr-design-studio/')) {
    if (!r.settings || typeof r.settings !== 'object') return { ok: false, error: 'That studio file has no settings in it.' };
    const { updatedAt: _when, ...settings } = normaliseStudio(r.settings);
    return { ok: true, settings, what: 'studio file', used: 0, ignored: dropped(r.settings as Raw, settings) };
  }
  const next = normaliseStudio(onto);
  let used = 0;
  const ignored: string[] = [];
  let seen = 0;
  for (const [at, value] of leaves(r)) {
    if (++seen > 5000) break;
    const s = known.get(at.join('.').toLowerCase()) ?? known.get(at.map((k) => ALSO[k.toLowerCase()] ?? k.toLowerCase()).join('.'));
    const v = s && valueFor(s, value);
    if (!s || v === undefined) {
      ignored.push(at.join('.'));
      continue;
    }
    putSetting(s, next, v);
    used++;
  }
  // A palette that is one of the ready-made schemes is that scheme again.
  const scheme = SCHEMES.find((c) => (['day', 'night'] as const).every((g) => PALETTE_KEYS.every((k) => (next.palette[g]?.[k] ?? STOCK_PALETTE[g][k]).toLowerCase() === c[g][k].toLowerCase())));
  if (scheme && scheme.id !== SCHEMES[0].id) next.scheme = scheme.id;
  if (!seen) return { ok: false, error: 'There are no design tokens in that file.' };
  if (!used) return { ok: false, error: `None of its ${seen} tokens is one the studio has. It knows names like color.dark.page and font.family.headline.` };
  return { ok: true, settings: normaliseStudio(next), what: 'design tokens', used, ignored };
}
