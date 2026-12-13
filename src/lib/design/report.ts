// Typed view of system-report.json, which scripts/check-design-system.mjs
// writes on --update / --report.
import raw from './system-report.json';

export type Category = 'colour' | 'radius' | 'font' | 'shadow' | 'measure' | 'grid';
export type Tally = Partial<Record<Category, number>> & { total: number };

export interface ReportPage {
  route: string;
  file: string;
  frame: string | null;
  onLayout: boolean;
  layout: { layout: string; sections: string | null } | null;
  /** .sr-grid kinds the page renders (its own and its imports'), `kind` or `kind/ratio` -> count. */
  grids?: Record<string, number>;
  grid: number;
  offSystem: number;
}

export interface DesignReport {
  generatedAt: string;
  total: number;
  byCategory: Record<Category, number>;
  byArea: Record<string, Tally>;
  files: Array<Tally & { file: string }>;
  pages: ReportPage[];
}

export const designReport = raw as unknown as DesignReport;
