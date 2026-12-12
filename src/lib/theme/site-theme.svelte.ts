// The site's theme: night by default, paper on request (owner decision,
// 2026-12-12). The /health family has run this way since it was rebuilt; the
// rest of the site follows it one page family at a time.
//
// TWO RULES that keep the rollout safe:
//
//  * A page is only themed once it has MOVED onto the system — it renders
//    inside `PageFrame` with `themed`. Every other page keeps the paper it was
//    drawn for, because its hand-written ink-on-cream values would invert into
//    nonsense on the night ground. The toggle only appears where it works.
//  * ONE PER REQUEST, NEVER A MODULE SINGLETON — the same reason the /health
//    theme gives. The value lives in a `$state` created by the root layout and
//    handed down through context, so one visitor's toggle never repaints the
//    next visitor's server render.
//
// The choice is a cookie on `/`, read by the root layout's server load, so the
// SERVER renders the right ground and nothing flashes cream before hydration.
import { getContext, setContext } from 'svelte';

export type SiteTheme = 'day' | 'night';

export const SITE_THEME_COOKIE = 'sr_theme';
/** The attribute sr-tokens.css keys its dark values on. */
export const SITE_THEME_ATTR = 'data-sr-theme';

const KEY = Symbol('site-theme');

export interface SiteThemeState {
  readonly value: SiteTheme;
  set(next: SiteTheme): void;
}

/** Night unless the reader has chosen paper. Any other value is ignored. */
export function themeFromCookie(value: string | undefined | null): SiteTheme {
  return value === 'day' ? 'day' : 'night';
}

export function provideSiteTheme(initial: SiteTheme): SiteThemeState {
  let value = $state<SiteTheme>(initial);
  const theme: SiteThemeState = {
    get value() {
      return value;
    },
    set(next) {
      value = next;
      const year = 60 * 60 * 24 * 365;
      document.cookie = `${SITE_THEME_COOKIE}=${next}; path=/; max-age=${year}; samesite=lax`;
    },
  };
  setContext(KEY, theme);
  return theme;
}

/** The theme from any component under the root layout; null in a bare render (tests). */
export function useSiteTheme(): SiteThemeState | null {
  try {
    return getContext<SiteThemeState | undefined>(KEY) ?? null;
  } catch {
    return null;
  }
}

/**
 * Mark <html> so the ground behind the frame, the overscroll, and anything a
 * themed page portals to <body> (drills, modals, menus) take the same tokens.
 * Called by a themed `PageFrame` on mount and cleared when it unmounts, so the
 * night ground can never follow a reader onto a page that has not moved yet.
 */
export function stampSiteTheme(theme: SiteTheme | null) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (theme === 'night') root.setAttribute(SITE_THEME_ATTR, 'dark');
  else root.removeAttribute(SITE_THEME_ATTR);
}
