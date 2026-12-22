/** Putting a ready-made colour scheme or a whole look on a layer. Studio only. */
import { lookKnobs, putPairing, setKnobs } from './controls';
import type { KnobValues } from './knobs';
import type { ThemeLayer } from './model';
import { PAIRINGS, SCHEMES, type Look, type Scheme } from './themes';

export function putScheme(l: ThemeLayer, sc: Scheme, site: boolean): void {
  // The original on every page is no setting at all.
  if (site && sc.id === SCHEMES[0].id) {
    Object.assign(l, { palette: {}, accent: {}, second: {} });
    delete l.scheme;
    return;
  }
  l.palette = { day: { ...sc.day }, night: { ...sc.night } };
  l.accent = { ...sc.accent };
  l.second = { ...sc.second };
  l.scheme = sc.id;
}

/** Colours, type, shape and finish. How big text is, and how it reads, stay as they were. */
export function putLook(l: ThemeLayer, look: Look, site: boolean, inherited: KnobValues): void {
  putScheme(l, SCHEMES.find((s) => s.id === look.scheme)!, site);
  putPairing(l, PAIRINGS.find((p) => p.id === look.pairing)!, site);
  setKnobs(l, lookKnobs(look), inherited);
  if (site && look.grain === 1) delete l.grain;
  else l.grain = look.grain;
  if (site && look.tints === 1) delete l.tints;
  else l.tints = look.tints;
  if (look.highlight) l.highlight = look.highlight;
  else delete l.highlight;
}
