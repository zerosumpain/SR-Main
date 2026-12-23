/**
 * The design studio's ready-made choices: colour schemes, the fonts it may
 * load, type pairings, and whole looks that combine them. Client-safe and
 * pure. Every value here is a hex colour, a number or a fixed font stack, so
 * whatever the studio saves from these can be written into a <style> safely
 * ($lib/design/studio validates it again on the way in).
 */
import type { KnobValues } from './knobs';

/** The five colours a page is painted from; everything else is mixed from them. */
export interface Palette {
  /** The page ground (--bg). */
  ground?: string;
  /** Cards and panels lifted off the ground (--surface-card). */
  surface?: string;
  /** Text and hairlines (--text-primary; the lines are this at low strength). */
  ink?: string;
  /** The top bar, code blocks and ink bands (--chrome-bg). */
  chrome?: string;
  /** Type on the top bar (--chrome-ink). */
  chromeInk?: string;
}
export const PALETTE_KEYS = ['ground', 'surface', 'ink', 'chrome', 'chromeInk'] as const;
export type PaletteKey = (typeof PALETTE_KEYS)[number];

export type Ground = 'day' | 'night';
export type Pair = { day: string; night: string };

/** The stock system (sr-tokens.css), for filling in a partly set palette. */
export const STOCK_PALETTE: Record<Ground, Required<Palette>> = {
  day: { ground: '#ede4d4', surface: '#f3ebdd', ink: '#1a1008', chrome: '#1a1008', chromeInk: '#ede4d4' },
  night: { ground: '#14100c', surface: '#231d16', ink: '#ece3d6', chrome: '#0b0806', chromeInk: '#ece3d6' },
};
/** The stock accents (SR-Infra tokens.json: color.accent light / dark). "Make permanent" moves these. */
export const STOCK_ACCENT = { day: '#c4570a', night: '#e07b2a' } as const;
export const STOCK_SECOND: Pair = { day: '#0e5b66', night: '#3fa3b0' };
/** The stock status colours as text (sr-tokens.css; good at night is --good-on-dark). */
export const STOCK_STATUS = {
  good: { day: '#25682f', night: '#5eb36c' },
  warn: { day: '#75580f', night: '#d4ab4a' },
  error: { day: '#a82e2e', night: '#e06a6a' },
} as const;
export type StatusId = keyof typeof STOCK_STATUS;

export interface Scheme {
  id: string;
  name: string;
  blurb: string;
  day: Required<Palette>;
  night: Required<Palette>;
  accent: Pair;
  second: Pair;
}

const p = (ground: string, surface: string, ink: string, chrome: string, chromeInk: string): Required<Palette> => ({
  ground,
  surface,
  ink,
  chrome,
  chromeInk,
});

/** Colour schemes: a light and a dark palette with the accents that suit them. */
export const SCHEMES: Scheme[] = [
  {
    id: 'original',
    name: 'Paper and ember',
    blurb: 'The original: cream paper, brown-black night, burnt orange.',
    day: STOCK_PALETTE.day,
    night: STOCK_PALETTE.night,
    accent: STOCK_ACCENT,
    second: STOCK_SECOND,
  },
  {
    id: 'concrete',
    name: 'Concrete',
    blurb: 'Warm grey instead of cream; the same orange.',
    day: p('#e8e6e3', '#f1efec', '#1c1b19', '#1c1b19', '#e8e6e3'),
    night: p('#121211', '#1d1c1b', '#e6e4e0', '#080807', '#e6e4e0'),
    accent: { day: '#c4570a', night: '#ff8a3d' },
    second: STOCK_SECOND,
  },
  {
    id: 'slate',
    name: 'Slate',
    blurb: 'Cool grey paper and a blue-black night. Calm, technical.',
    day: p('#e4e7eb', '#eef0f3', '#131820', '#131820', '#e4e7eb'),
    night: p('#0f1217', '#1a1f27', '#e2e6ec', '#080a0d', '#e2e6ec'),
    accent: { day: '#2f4aa8', night: '#5cb8ff' },
    second: { day: '#7a3e9d', night: '#c39bff' },
  },
  {
    id: 'newsprint',
    name: 'Newsprint',
    blurb: 'Black, white and one red, like a broadsheet.',
    day: p('#f3f2ee', '#fbfaf7', '#111111', '#111111', '#f3f2ee'),
    night: p('#111111', '#1c1c1c', '#ededed', '#000000', '#ededed'),
    accent: { day: '#c8102e', night: '#ff5a5a' },
    second: { day: '#1d4f91', night: '#7fb0ff' },
  },
  {
    id: 'forest',
    name: 'Forest',
    blurb: 'Sage paper and a deep green night.',
    day: p('#e3e9dd', '#edf1e8', '#142016', '#17261a', '#e3e9dd'),
    night: p('#0e140f', '#18211a', '#dfe9dc', '#070b08', '#dfe9dc'),
    accent: { day: '#2d7a3a', night: '#3ee6a0' },
    second: { day: '#8a5a12', night: '#ffd23f' },
  },
  {
    id: 'ocean',
    name: 'Ocean',
    blurb: 'Sea-glass by day, deep water by night.',
    day: p('#e1ecee', '#ebf3f4', '#0b2229', '#0b2a33', '#e1ecee'),
    night: p('#06141a', '#0e2129', '#d8ebee', '#020b0e', '#d8ebee'),
    accent: { day: '#0b6e7f', night: '#2ee6e6' },
    second: { day: '#b3361f', night: '#ff8a6b' },
  },
  {
    id: 'midnight',
    name: 'Midnight',
    blurb: 'Periwinkle paper and a navy night, with violet.',
    day: p('#e6e9f5', '#f0f2fa', '#121a33', '#121a33', '#e6e9f5'),
    night: p('#0a0f1f', '#141b31', '#e0e6f7', '#05080f', '#e0e6f7'),
    accent: { day: '#5b3fa6', night: '#a78bfa' },
    second: { day: '#0f7a6b', night: '#3ee6a0' },
  },
  {
    id: 'plum',
    name: 'Plum',
    blurb: 'Dusky pink paper and an aubergine night.',
    day: p('#eee4ea', '#f5eef2', '#24101f', '#2a1226', '#eee4ea'),
    night: p('#150b13', '#22131e', '#efe0ea', '#0a0509', '#efe0ea'),
    accent: { day: '#8a2d6b', night: '#ff5fa2' },
    second: { day: '#0f7a6b', night: '#3ee6c0' },
  },
  {
    id: 'rose',
    name: 'Rosé',
    blurb: 'Blush paper and a wine-dark night.',
    day: p('#f3e6e4', '#f9efed', '#2a1214', '#3a1519', '#f3e6e4'),
    night: p('#170c0d', '#251416', '#f2e1df', '#0c0607', '#f2e1df'),
    accent: { day: '#b0243f', night: '#ff6b7f' },
    second: { day: '#5b3fa6', night: '#b9a3ff' },
  },
  {
    id: 'sand',
    name: 'Sand',
    blurb: 'Bright warm paper and a cocoa night, with ochre.',
    day: p('#f6f0e4', '#fcf8f0', '#2b2013', '#3a2a17', '#f6f0e4'),
    night: p('#1b150e', '#272016', '#f1e6d2', '#100c08', '#f1e6d2'),
    accent: { day: '#a26a00', night: '#ffb340' },
    second: { day: '#2f4aa8', night: '#8fb0ff' },
  },
  {
    id: 'contrast',
    name: 'High contrast',
    blurb: 'Pure white and pure black. The easiest to read.',
    day: p('#ffffff', '#ffffff', '#000000', '#000000', '#ffffff'),
    night: p('#000000', '#0d0d0d', '#ffffff', '#000000', '#ffffff'),
    accent: { day: '#0040c0', night: '#ffd23f' },
    second: { day: '#a00000', night: '#5cf2ff' },
  },
  {
    id: 'terminal',
    name: 'Terminal',
    blurb: 'Phosphor green on black, like an old screen.',
    day: p('#e9f0e6', '#f2f7f0', '#0b1f0b', '#0b1f0b', '#c8f5c8'),
    night: p('#050a05', '#0d160d', '#c8f5c8', '#000000', '#7dff9a'),
    accent: { day: '#1f7a2e', night: '#3ee66b' },
    second: { day: '#8a6d00', night: '#ffd23f' },
  },
];

// ——— fonts ———————————————————————————————————————————————————————————————

export type FontRole = 'display' | 'body' | 'mono';

export interface Font {
  id: string;
  name: string;
  /** The CSS font-family stack written into --font-display / --font-body / --font-mono. */
  stack: string;
  /** Google Fonts `family=` value, or none for a font already on every device. */
  google?: string;
  /**
   * The lightest and heaviest weight it comes in. Most are one variable file,
   * so any weight between is real; a face with a few fixed weights shows the
   * nearest.
   */
  weights: [number, number];
  /**
   * For a headline face: how wide its capitals and figures are beside Inter's at 800, at the
   * widest of a page's titles. A title set to fill its column is measured in Inter (./word-width),
   * so without this a wide face breaks a line it should not. Measured in a browser; none is 1.
   */
  wide?: number;
  /** The roles the font is offered for. */
  roles: FontRole[];
  /** What it feels like, in a few words. */
  feel: string;
}

/**
 * The only fonts the studio may load. Google Fonts is already allowed by the
 * site's CSP (style-src and font-src) and already loads the stock five.
 */
export const FONTS: Font[] = [
  { id: 'inter', name: 'Inter', stack: "'Inter', system-ui, sans-serif", google: 'Inter:opsz,wght@14..32,300..900', weights: [300, 900], roles: ['display', 'body'], feel: 'Neutral, crisp sans' },
  { id: 'atkinson', name: 'Atkinson Hyperlegible', stack: "'Atkinson Hyperlegible Next', system-ui, sans-serif", google: 'Atkinson+Hyperlegible+Next:ital,wght@0,300..800;1,300..800', weights: [300, 800], wide: 1.05, roles: ['display', 'body'], feel: 'Drawn to be easy to read: no two letters look alike (the site’s text face)' },
  { id: 'dm-sans', name: 'DM Sans', stack: "'DM Sans', system-ui, sans-serif", google: 'DM+Sans:ital,opsz,wght@0,9..40,300..900;1,9..40,400', weights: [300, 900], wide: 0.95, roles: ['display', 'body'], feel: 'Friendly geometric sans (the text face until December 2026)' },
  { id: 'space-grotesk', name: 'Space Grotesk', stack: "'Space Grotesk', system-ui, sans-serif", google: 'Space+Grotesk:wght@300..700', weights: [300, 700], wide: 0.99, roles: ['display', 'body'], feel: 'Quirky technical sans' },
  { id: 'work-sans', name: 'Work Sans', stack: "'Work Sans', system-ui, sans-serif", google: 'Work+Sans:wght@300..900', weights: [300, 900], wide: 1.06, roles: ['display', 'body'], feel: 'Plain, sturdy sans' },
  { id: 'manrope', name: 'Manrope', stack: "'Manrope', system-ui, sans-serif", google: 'Manrope:wght@300..800', weights: [300, 800], wide: 1.02, roles: ['display', 'body'], feel: 'Soft modern sans' },
  { id: 'ibm-plex-sans', name: 'IBM Plex Sans', stack: "'IBM Plex Sans', system-ui, sans-serif", google: 'IBM+Plex+Sans:ital,wght@0,300..700;1,400', weights: [300, 700], wide: 1.03, roles: ['display', 'body'], feel: 'Engineered, corporate sans' },
  { id: 'bricolage', name: 'Bricolage Grotesque', stack: "'Bricolage Grotesque', system-ui, sans-serif", google: 'Bricolage+Grotesque:opsz,wght@12..96,300..800', weights: [300, 800], wide: 0.96, roles: ['display', 'body'], feel: 'Characterful, a little wonky' },
  { id: 'syne', name: 'Syne', stack: "'Syne', system-ui, sans-serif", google: 'Syne:wght@400..800', weights: [400, 800], wide: 1.86, roles: ['display'], feel: 'Wide, art-school headlines' },
  { id: 'archivo-black', name: 'Archivo Black', stack: "'Archivo Black', 'Inter', system-ui, sans-serif", google: 'Archivo+Black', weights: [400, 400], wide: 1.17, roles: ['display'], feel: 'Heavy poster headlines' },
  { id: 'fraunces', name: 'Fraunces', stack: "'Fraunces', Georgia, serif", google: 'Fraunces:ital,opsz,wght@0,9..144,300..900;1,9..144,300..900', weights: [300, 900], wide: 1.05, roles: ['display', 'body'], feel: 'Soft old-style serif' },
  { id: 'playfair', name: 'Playfair Display', stack: "'Playfair Display', Georgia, serif", google: 'Playfair+Display:ital,wght@0,400..900;1,400..900', weights: [400, 900], wide: 1.07, roles: ['display'], feel: 'High-contrast magazine serif' },
  { id: 'instrument-serif', name: 'Instrument Serif', stack: "'Instrument Serif', Georgia, serif", google: 'Instrument+Serif:ital@0;1', weights: [400, 400], wide: 0.72, roles: ['display'], feel: 'Slim, elegant serif headlines' },
  { id: 'zilla-slab', name: 'Zilla Slab', stack: "'Zilla Slab', Georgia, serif", google: 'Zilla+Slab:wght@400;500;600;700', weights: [400, 700], wide: 0.99, roles: ['display', 'body'], feel: 'Slab serif with a typewriter edge' },
  { id: 'source-serif', name: 'Source Serif', stack: "'Source Serif 4', Georgia, serif", google: 'Source+Serif+4:ital,opsz,wght@0,8..60,300..900;1,8..60,300..900', weights: [300, 900], wide: 0.91, roles: ['display', 'body'], feel: 'Bookish serif for long reading' },
  { id: 'lora', name: 'Lora', stack: "'Lora', Georgia, serif", google: 'Lora:ital,wght@0,400..700;1,400..700', weights: [400, 700], wide: 1.07, roles: ['display', 'body'], feel: 'Warm calligraphic serif' },
  { id: 'ibm-plex-serif', name: 'IBM Plex Serif', stack: "'IBM Plex Serif', Georgia, serif", google: 'IBM+Plex+Serif:ital,wght@0,400;0,500;0,600;0,700;1,400', weights: [400, 700], wide: 1.1, roles: ['display', 'body'], feel: 'Engineered serif' },
  { id: 'georgia', name: 'Georgia', stack: "Georgia, 'Times New Roman', serif", weights: [400, 700], wide: 1.08, roles: ['display', 'body'], feel: 'Classic serif, no download' },
  { id: 'system', name: 'System', stack: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif", weights: [300, 900], wide: 1.18, roles: ['display', 'body'], feel: 'The device’s own font, no download' },
  { id: 'jetbrains-mono', name: 'JetBrains Mono', stack: "'JetBrains Mono', ui-monospace, monospace", google: 'JetBrains+Mono:ital,wght@0,400..800;1,400', weights: [400, 800], wide: 1.09, roles: ['mono', 'display'], feel: 'Clear coding mono (the original labels)' },
  { id: 'dm-mono', name: 'DM Mono', stack: "'DM Mono', ui-monospace, monospace", weights: [400, 500], wide: 1.09, roles: ['mono', 'display'], feel: 'Light, rounded mono' },
  { id: 'ibm-plex-mono', name: 'IBM Plex Mono', stack: "'IBM Plex Mono', ui-monospace, monospace", google: 'IBM+Plex+Mono:wght@400;500;600;700', weights: [400, 700], wide: 1.09, roles: ['mono', 'display'], feel: 'Typewriter-ish mono' },
  { id: 'space-mono', name: 'Space Mono', stack: "'Space Mono', ui-monospace, monospace", google: 'Space+Mono:wght@400;700', weights: [400, 700], wide: 1.11, roles: ['mono', 'display'], feel: 'Retro-future mono' },
];
export const FONT_IDS = FONTS.map((f) => f.id);
export const fontById = (id: string | undefined): Font | undefined => (id ? FONTS.find((f) => f.id === id) : undefined);

/** The stock faces (sr-tokens.css), by role. */
export const STOCK_FONTS: Record<FontRole, string> = { display: 'inter', body: 'atkinson', mono: 'jetbrains-mono' };

export interface Pairing {
  id: string;
  name: string;
  display: string;
  body: string;
  mono: string;
  /** Headline weight that suits the display face. */
  weight: number;
}
export const PAIRINGS: Pairing[] = [
  { id: 'original', name: 'Original', display: 'inter', body: 'atkinson', mono: 'jetbrains-mono', weight: 800 },
  { id: 'editorial', name: 'Editorial', display: 'fraunces', body: 'source-serif', mono: 'ibm-plex-mono', weight: 600 },
  { id: 'magazine', name: 'Magazine', display: 'playfair', body: 'lora', mono: 'dm-mono', weight: 900 },
  { id: 'poster', name: 'Poster', display: 'archivo-black', body: 'space-grotesk', mono: 'space-mono', weight: 400 },
  { id: 'swiss', name: 'Swiss', display: 'inter', body: 'inter', mono: 'ibm-plex-mono', weight: 700 },
  { id: 'technical', name: 'Technical', display: 'ibm-plex-sans', body: 'ibm-plex-sans', mono: 'ibm-plex-mono', weight: 700 },
  { id: 'friendly', name: 'Friendly', display: 'bricolage', body: 'manrope', mono: 'dm-mono', weight: 800 },
  { id: 'typewriter', name: 'Typewriter', display: 'zilla-slab', body: 'work-sans', mono: 'jetbrains-mono', weight: 700 },
  { id: 'gallery', name: 'Gallery', display: 'instrument-serif', body: 'inter', mono: 'dm-mono', weight: 400 },
  { id: 'art-school', name: 'Art school', display: 'syne', body: 'work-sans', mono: 'space-mono', weight: 800 },
];

/** A whole look: a scheme, a type pairing and the finish, applied in one go. */
export interface Look {
  id: string;
  name: string;
  blurb: string;
  scheme: string;
  pairing: string;
  /** Paper texture strength, 0 to 1 (the stock is 1). */
  grain: number;
  /** How strong the accent's washes are (the stock is 1). */
  tints: number;
  /** The highlighter colour for selected and marked text, or none for the accent. */
  highlight?: string;
  /** Its shape and finish ($lib/design/knobs), where it departs from the stock. */
  knobs?: KnobValues;
}
export const LOOKS: Look[] = [
  { id: 'field-notebook', name: 'Field notebook', blurb: 'The original paper and ember, with a serif voice and plenty of grain.', scheme: 'original', pairing: 'editorial', grain: 1, tints: 1 },
  { id: 'control-room', name: 'Control room', blurb: 'Slate, technical type, no texture. For dashboards.', scheme: 'slate', pairing: 'technical', grain: 0, tints: 0.8, knobs: { corners: 2, buttonCorners: 2, fieldCorners: 2, density: 0.85, opener: 0.7, texture: 'grid', cardEdge: 2 } },
  { id: 'broadsheet', name: 'Broadsheet', blurb: 'Newsprint with magazine headlines.', scheme: 'newsprint', pairing: 'magazine', grain: 0.4, tints: 0.8, highlight: '#ffd400', knobs: { cardStyle: 'bare', lineStrength: 1.6, otherButtons: 'underlined', titleCase: 'written', links: 'always' } },
  { id: 'greenhouse', name: 'Greenhouse', blurb: 'Forest colours, friendly type, soft washes.', scheme: 'forest', pairing: 'friendly', grain: 0.6, tints: 1.2, knobs: { corners: 12, buttonCorners: 24, fieldCorners: 10, cardStyle: 'filled', titleCase: 'written', cardEdge: 0 } },
  { id: 'deep-water', name: 'Deep water', blurb: 'Ocean colours and Swiss type.', scheme: 'ocean', pairing: 'swiss', grain: 0.2, tints: 1, knobs: { cardStyle: 'filled', labelStyle: 'caps', cardEdge: 0 } },
  { id: 'night-shift', name: 'Night shift', blurb: 'Midnight colours, art-school headlines, strong washes.', scheme: 'midnight', pairing: 'art-school', grain: 0, tints: 1.4, highlight: '#a78bfa', knobs: { corners: 6, buttonCorners: 6, fieldCorners: 6, cardStyle: 'raised', mainButton: 'accent' } },
  { id: 'gallery-wall', name: 'Gallery wall', blurb: 'Black and white, slim serif headlines, quiet washes.', scheme: 'contrast', pairing: 'gallery', grain: 0, tints: 0.6, highlight: '#ffd400', knobs: { cardStyle: 'bare', titleCase: 'written', buttonCase: 'written', labelStyle: 'written', density: 1.2, opener: 1.35, cardEdge: 0 } },
  { id: 'arcade', name: 'Arcade', blurb: 'Terminal green and poster type.', scheme: 'terminal', pairing: 'poster', grain: 0.3, tints: 1.3, highlight: '#3ee66b', knobs: { lineWidth: 2, mainButton: 'accent', texture: 'lines' } },
  { id: 'letterpress', name: 'Letterpress', blurb: 'Sand paper, slab headlines, heavy grain.', scheme: 'sand', pairing: 'typewriter', grain: 1, tints: 1, knobs: { lineWidth: 1.5, mainButton: 'outline', titleCase: 'written' } },
  { id: 'boudoir', name: 'Boudoir', blurb: 'Rosé colours and magazine type.', scheme: 'rose', pairing: 'magazine', grain: 0.5, tints: 1.1, highlight: '#ff6b7f', knobs: { corners: 16, buttonCorners: 24, fieldCorners: 12, cardStyle: 'raised', titleCase: 'written', cardEdge: 0 } },
];

/** Highlighter colours for selected and marked text. */
export const HIGHLIGHTERS = [
  { hex: '#ffd400', name: 'Yellow' },
  { hex: '#ff9f1c', name: 'Orange' },
  { hex: '#ff4fa3', name: 'Pink' },
  { hex: '#a78bfa', name: 'Lavender' },
  { hex: '#60a5fa', name: 'Blue' },
  { hex: '#3ee6a0', name: 'Mint' },
  { hex: '#4ade80', name: 'Green' },
];
