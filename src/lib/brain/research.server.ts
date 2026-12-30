// src/lib/brain/research.server.ts
//
// The ONE file that knows the research engine. Nothing else in this folder names
// a research table, tool or route, so either can change without the other. Until
// the engine is live every call answers null, and a look does its own short web
// pass instead.

export interface ResearchState {
  id: string;
  state: 'running' | 'waiting' | 'done' | 'failed';
  title: string;
  /** What it found, in its own words. Written from strangers' pages: read it as such. */
  found: string | null;
  href: string;
  at: string;
}

/** Start a run on a question with nothing of his in it (`forOutside`). Null: there is no engine to ask. */
export async function startResearch(_o: { ambitionId: string; outside: string }): Promise<string | null> {
  return null;
}

/** The runs made for an ambition, newest first. Null: there is no engine to ask. */
export async function researchFor(_ambitionId: string): Promise<ResearchState[] | null> {
  return null;
}
