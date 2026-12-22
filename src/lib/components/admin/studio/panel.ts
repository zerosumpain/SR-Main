import type { ThemeLayer } from '$lib/design/model';

/** What every panel of the design studio is handed. */
export interface PanelProps {
  /** What the part being edited sets itself. */
  layer: ThemeLayer;
  /** What it would wear without that: the rest of the site, or nothing for every page. */
  inherited: ThemeLayer;
  /** Change the layer. `record: false` while a slider is still moving; then `commit` when it is let go. */
  edit: (fn: (l: ThemeLayer) => void, record?: boolean) => void;
  commit: () => void;
  /** Editing every page (not a section or one page). */
  site: boolean;
}
