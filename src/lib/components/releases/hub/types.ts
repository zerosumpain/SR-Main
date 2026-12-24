import type { CadenceWeek, ConsolePayload, LatestRelease } from '$lib/releases/console';
import type { KindSlice, ShowcaseItem, ShowcaseTotals } from '$lib/releases/public';
import type { ReleaseSessionsBand } from '$lib/releases/sessions.server';
import type { ShippedIdea } from '$lib/releases/desk';

/** Lines of source, by what they are, and over how many repositories. */
export interface SourceSize {
  code: number;
  documentation: number;
  tests: number;
  repositories: number;
}

/** What an anonymous reader gets — see the loader for what is withheld and why. */
export interface PublicReleasesData {
  mode: 'public';
  /** SR-Main's own source only. */
  source: SourceSize;
  today: string;
  /** When the page was made, so "2 hours ago" reads the same on both sides of hydration. */
  now: string;
  totals: ShowcaseTotals;
  cadence: CadenceWeek[];
  latest: LatestRelease | null;
  /** The mix over the FILTERED items — it describes what is on the page. */
  kindMix: KindSlice[];
  /** The kinds the whole safe corpus contains — what the picker may offer. */
  kindOptions: string[];
  items: ShowcaseItem[];
  /**
   * The surfaces on this page the viewer can open: public pages, and a
   * member's granted ones. Every other surface prints as text, so a
   * route pattern (`/jkai/canvas/[slug]`) or an owner page is never a link.
   */
  linkable: string[];
  filters: { kind: string; q: string; from: string; to: string };
}

/** What the owner gets — the whole console, formerly /admin/ops/releases. */
export interface OwnerReleasesData extends ConsolePayload {
  mode: 'owner';
  source: SourceSize;
  today: string;
  now: string;
  sampleData?: boolean;
  /**
   * The Claude Code sessions that produced the releases on this page, joined on
   * pull-request number. Owner-only by construction: the public branch of the
   * loader never fetches it, so `PublicReleasesData` has no such member and an
   * anonymous render cannot carry the bytes even by accident.
   */
  sessions: ReleaseSessionsBand;
  ideas: Record<string, ShippedIdea>;
}

export type ReleasesData = OwnerReleasesData | PublicReleasesData;
