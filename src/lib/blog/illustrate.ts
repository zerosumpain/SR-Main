/**
 * Drawings from Linework in a blog post: the parts both halves share, and where
 * in the document a drawing goes. No server imports, no Svelte.
 */
import type { EditorState } from '@tiptap/pm/state';

/** How a drawing is kept in a post. The post holds its own copy of the file. */
export const KEEP_AS = ['moving', 'still', 'png'] as const;
export type KeepAs = (typeof KEEP_AS)[number];

export const DRAW_MOTIONS = [
  { key: 'moving', label: 'Moving', hint: 'One movement that shows the idea' },
  { key: 'still', label: 'Still', hint: 'Nothing moves' },
  { key: 'acts', label: 'In steps', hint: 'Told a step at a time, on a loop' },
] as const;

export type DrawingCard = {
  key: string;
  version: number;
  title: string;
  alt: string;
  /** The finished picture as SVG text, shown only through an <img>. */
  picture: string;
  /** It moves, or is told in steps. */
  moves: boolean;
  href: string;
};

export type DrawingRun = {
  run: string;
  href: string;
  /** Still going, finished, or ended without a drawing. */
  state: 'going' | 'done' | 'ended';
  /** What it is doing, or why it ended. */
  say: string;
  spentUsd: number;
  drawings: DrawingCard[];
};

/** An SVG for an <img>: as a data address it can run nothing and fetch nothing. */
export const pictureSrc = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

const PASSAGE = 1500;

/** What the author is illustrating: the words selected, else the paragraph the cursor is in, else the one before it. */
export function passageAt(state: EditorState): string {
  const { from, to, empty, $from } = state.selection;
  const tidy = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, PASSAGE);
  if (!empty) {
    const picked = tidy(state.doc.textBetween(from, to, ' '));
    if (picked) return picked;
  }
  for (let i = Math.min($from.index(0), state.doc.childCount - 1); i >= 0; i--) {
    const node = state.doc.child(i);
    // The references block is the post's footnotes, not something it says.
    const text = node.type.name === 'references' ? '' : tidy(node.textBetween(0, node.content.size, ' '));
    if (text) return text;
  }
  return '';
}

/**
 * Where a drawing goes: after the whole block the cursor is in, so it never
 * replaces the words that were selected to describe it, and never lands inside
 * a list or a callout. An empty paragraph is taken over.
 */
export function placeAfter(state: EditorState): number | { from: number; to: number } {
  const { $to } = state.selection;
  if ($to.depth === 0) return state.selection.to;
  const block = $to.node(1);
  if (block.type.name === 'paragraph' && block.content.size === 0) return { from: $to.before(1), to: $to.after(1) };
  return $to.after(1);
}
