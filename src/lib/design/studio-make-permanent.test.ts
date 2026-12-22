// scripts/studio-make-permanent.mjs applied to this checkout's own files, with
// an export written by the studio's own `permanentExport`: the two halves of
// "Make permanent" have to agree on every file they touch.
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { applyPermanent } from '../../../scripts/studio-make-permanent.mjs';
import { SCALES, STOCK_ACCENT, normaliseStudio } from './studio';
import { diffStudio } from './diff';
import { permanentChanges, permanentExport, withoutMoved } from './studio-permanent';

const FILES = [
  'src/lib/styles/sr-layouts.css',
  'src/app.css',
  'src/lib/layout/layouts.ts',
  'src/lib/layout/page-layouts.ts',
  'src/lib/design/model.ts',
  'src/lib/design/themes.ts',
];

/** The parts of SR-Infra's design/tokens.json the studio writes to. */
function infraTokens(): string {
  const both = (light: string, dark: string) => ({ light, dark });
  const color: Record<string, unknown> = {
    accent: both(STOCK_ACCENT.day, STOCK_ACCENT.night),
    'accent-text': both('#943f07', '#e07b2a'),
    'accent-hover': both('#a84808', '#f0913f'),
    'accent-on-dark': { light: '#e8863a' },
    'accent-on-dark-09': { light: 'rgba(232, 134, 58, 0.09)', note: 'lit tile fill on ink' },
    'accent-on-dark-40': { light: 'rgba(232, 134, 58, 0.4)', note: 'lit tile border on ink' },
  };
  for (const n of ['04', '08', '14', '20', '25', '35', '50']) color[`accent-tint-${n}`] = both('x', 'y');
  const fontSize: Record<string, unknown> = {};
  const space: Record<string, unknown> = { 'sp-14': '14px', 'tile-gap': '{sp-14}' };
  for (const s of SCALES) {
    for (const [token, stock] of Object.entries(s.tokens)) {
      const value = stock.includes('clamp(') ? { css: stock, swift: '20px' } : stock.replace(/^var\(--(sp-\d+)\)$/, '{$1}');
      (token.startsWith('--fs-') ? fontSize : space)[token.slice(2)] = value;
    }
  }
  const layout = { 'page-max-wide': { css: '1500px' } };
  return `${JSON.stringify({ color, fontSize, space, layout, shadow: { 'accent-glow': { css: 'x' } } }, null, 2)}\n`;
}

function checkout(): Map<string, string> {
  const files = new Map(FILES.map((f) => [f, readFileSync(f, 'utf8')]));
  files.set('infra:design/tokens.json', infraTokens());
  return files;
}

const SETTINGS = normaliseStudio({
  tokens: { '--layout-rail': '220px', '--layout-gap': '30px', '--tile-gap': '18px', '--page-max-wide': '1600px', '--layout-split-lead': 'minmax(0, 7fr) minmax(0, 3fr)' },
  layoutTokens: { gallery: { '--layout-picture-min': '120px' }, dashboard: { '--layout-card-min': '240px' } },
  pageLayouts: { '/blog': 'reader', '/not-listed': 'ledger' },
  accent: { day: '#2f4aa8', night: '#5cb8ff' },
  pageAccents: [{ route: '/health', night: '#22ccaa' }],
  scales: { text: 1.1, room: 0.8 },
});

function syntaxErrors(file: string, text: string): string[] {
  const out = ts.transpileModule(text, { fileName: file, reportDiagnostics: true, compilerOptions: { module: ts.ModuleKind.ESNext } });
  return (out.diagnostics ?? []).map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
}

describe('studio-make-permanent', () => {
  it('applies every edit the studio exports, and the code still parses', () => {
    const before = checkout();
    const { files, problems, skipped } = applyPermanent(before, permanentExport(SETTINGS), { infra: true });
    expect(problems).toEqual([]);
    expect(skipped).toEqual([]);

    const layoutsCss = files.get('src/lib/styles/sr-layouts.css')!;
    expect(layoutsCss).toContain('--layout-rail: 220px; /* index / reader contents');
    expect(layoutsCss).toContain('--layout-gap: 30px;');
    expect(layoutsCss).toContain('--layout-split-lead: minmax(0, 7fr) minmax(0, 3fr);');

    const appCss = files.get('src/app.css')!;
    expect(appCss).toContain('--accent: #5cb8ff;');
    // Only the reading and jkai night block moved.
    expect(appCss.split('\n').filter((l: string, i: number) => l !== before.get('src/app.css')!.split('\n')[i])).toHaveLength(3);

    const layouts = files.get('src/lib/layout/layouts.ts')!;
    expect(layouts).toContain("'--layout-picture-min': '120px'");
    expect(layouts).toMatch(/dashboard: \{[\s\S]*?tokens: \{ '--layout-card-min': '240px' \},\n {2}\},/);

    const registry = files.get('src/lib/layout/page-layouts.ts')!;
    expect(registry).toContain("'/blog': { layout: 'reader' },");
    expect(registry).toContain("Chosen in the design studio and made permanent.\n  '/not-listed': { layout: 'ledger' },\n};");

    const studio = files.get('src/lib/design/model.ts')!;
    expect(studio).toContain("initial: '220px',");
    expect(studio).toContain("initial: '18px',");
    expect(studio).toContain("initial: '1600px',");
    expect(files.get('src/lib/design/themes.ts')!).toContain("STOCK_ACCENT = { day: '#2f4aa8', night: '#5cb8ff' }");
    expect(studio).toContain("{ name: '--layout-gap', kind: 'length', initial: '30px', sheet: 'layouts' },");

    const tokens = JSON.parse(files.get('infra:design/tokens.json')!);
    expect(tokens.color.accent).toEqual({ light: '#2f4aa8', dark: '#5cb8ff' });
    expect(tokens.color['accent-tint-14'].dark).toBe('rgba(92, 184, 255, 0.17)');
    expect(tokens.color['accent-on-dark-09']).toEqual({ light: 'rgba(92, 184, 255, 0.09)', note: 'lit tile fill on ink' });
    expect(tokens.space['tile-gap']).toBe('18px');
    expect(tokens.layout['page-max-wide'].css).toBe('1600px');
    expect(tokens.fontSize['fs-body']).toBe('1.1688rem');
    expect(tokens.space.gutter).toEqual({ css: 'clamp(16px, 2.4vw, 35.2px)', swift: '20px' });
    expect(tokens.space['tile-pad']).toBe('14.4px');
    expect(studio).toContain("'--fs-body': '1.1688rem',");
    expect(studio).toContain("'--tile-pad': '14.4px',");

    for (const f of ['src/lib/layout/layouts.ts', 'src/lib/layout/page-layouts.ts', 'src/lib/design/model.ts', 'src/lib/design/themes.ts']) {
      expect(syntaxErrors(f, files.get(f)!), f).toEqual([]);
    }
  });

  it('leaves the shared tokens alone without an SR-Infra checkout', () => {
    const before = checkout();
    const { files, problems, skipped } = applyPermanent(before, permanentExport(SETTINGS), { infra: false });
    expect(problems).toEqual([]);
    expect(skipped.some((s: string) => s.includes('Highlight colour on dark pages'))).toBe(true);
    expect(skipped.some((s: string) => s.startsWith('Space between cards'))).toBe(true);
    expect(files.get('src/app.css')).toBe(before.get('src/app.css'));
    expect(files.get('infra:design/tokens.json')).toBe(before.get('infra:design/tokens.json'));
    expect(files.get('src/lib/styles/sr-layouts.css')).toContain('--layout-rail: 220px;');
  });

  it('writes nothing when the code has moved since the export', () => {
    const exp = permanentExport(SETTINGS);
    const moved = exp.edits.map((e) => (e.kind === 'css-token' && e.token === '--layout-rail' ? { ...e, from: '260px' } : e));
    const { problems } = applyPermanent(checkout(), { ...exp, edits: moved }, { infra: true });
    expect(problems).toEqual([expect.stringContaining('--layout-rail in :root is 248px, expected 260px')]);
    expect(applyPermanent(checkout(), { kind: 'something else' }).problems).toHaveLength(1);
  });
});

describe('once the release is live', () => {
  const published = normaliseStudio({
    ...SETTINGS,
    type: { display: 'lora' },
    palette: { night: { ground: '#101418' } },
    knobs: { corners: 14 },
  });

  it('clears from the studio what went into the code, and nothing else', () => {
    const left = withoutMoved(published, published);
    // Nothing left that the code could take, and all that it could not.
    expect(permanentChanges(left).edits).toEqual([]);
    expect(permanentChanges(left).stays).toEqual(permanentChanges(published).stays);
    expect(left).toMatchObject({ type: { display: 'lora' }, palette: { night: { ground: '#101418' } }, knobs: { corners: 14 }, scopes: [{ route: '/health' }] });
  });

  it('keeps a value changed since it was published', () => {
    const draft = structuredClone(published);
    draft.tokens['--layout-rail'] = '300px';
    draft.scales.text = 1.2;
    const names = { scope: () => '', page: (r: string) => r, layout: (l: string) => l };
    expect(diffStudio(normaliseStudio({ ...published, tokens: {}, scales: {}, accent: {}, layoutTokens: {}, pageLayouts: {} }), withoutMoved(draft, published), names).map((c) => c.key)).toEqual(['site|text', 'site|--layout-rail']);
  });
});
