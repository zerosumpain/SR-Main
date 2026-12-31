/**
 * Illustrating a post with Linework: finding a drawing, asking for one, and
 * keeping the one chosen.
 *
 * What is chosen is COPIED into the post's own image store. The published page
 * never asks Linework for anything, so a drawing changed or removed there later
 * leaves the post as it was, and Linework being down cannot blank a picture.
 *
 * Only what the author is illustrating is sent: the passage, and their own ask.
 */
import { randomUUID } from 'node:crypto';
import { ExtractedAppError, getFromExtracted, postToExtracted, requestExtracted } from '$lib/server/extracted-app';
import { saveBlogImage } from './image-store';
import type { DrawingCard, DrawingRun, KeepAs } from './illustrate';
import { recordUpload, setMediaAlt } from './media.server';

const API = '/projects/linework/api/v1';
const KEY = /^[a-z0-9][a-z0-9-]{0,63}$/;
const RUN = /^[\w-]{1,64}$/;
const MAX_BYTES = 8 * 1024 * 1024;

export class DrawingError extends Error {
  constructor(
    message: string,
    readonly status = 502,
  ) {
    super(message);
  }
}

/** Linework's own words when it said no, else that it could not be reached. */
function told(err: unknown): never {
  if (err instanceof DrawingError) throw err;
  if (err instanceof ExtractedAppError && err.detail) throw new DrawingError(err.detail, 502);
  console.error('[blog linework]', err instanceof Error ? err.message : err);
  throw new DrawingError('Linework is not answering. Try again in a minute.', 503);
}

type RawCard = { key?: unknown; version?: unknown; title?: unknown; alt?: unknown; picture?: unknown; moves?: unknown; told?: unknown; story?: unknown };

function card(c: RawCard): DrawingCard | null {
  if (typeof c.key !== 'string' || !KEY.test(c.key) || typeof c.picture !== 'string') return null;
  return {
    key: c.key,
    version: Number(c.version) || 1,
    title: String(c.title ?? '').slice(0, 200),
    alt: String(c.alt ?? '').slice(0, 500),
    picture: c.picture,
    moves: c.moves === true || c.told === true || !!c.story,
    href: `/projects/linework/d/${c.key}`,
  };
}

export async function findDrawings(q: string, offset: number): Promise<{ total: number; drawings: DrawingCard[] }> {
  const query = new URLSearchParams({ drawn: '1', limit: '12', offset: String(offset), q: q.slice(0, 120) });
  const got = await getFromExtracted<{ total?: unknown; cards?: RawCard[] }>('linework', `${API}/drawings?${query}`, { timeoutMs: 15_000 }).catch(told);
  return { total: Number(got.total) || 0, drawings: (got.cards ?? []).map(card).filter((c): c is DrawingCard => c !== null) };
}

/** The passage as the facts a drawing may state: a sentence each, within what Linework takes. */
export function factsFrom(passage: string): string[] {
  return (passage.replace(/\s+/g, ' ').match(/[^.!?]+[.!?]*/g) ?? [])
    .map((s) => s.trim().slice(0, 240))
    .filter((s) => s.length > 3)
    .slice(0, 12);
}

export async function askForDrawing(o: { ask: string; passage: string; motion: string; title: string }): Promise<string> {
  const ask = o.ask.trim();
  const passage = o.passage.trim();
  if (!ask && !passage) throw new DrawingError('Say what to draw.', 400);
  // What it shows comes first: Linework names the drawing from how the ask begins.
  const what = ask || (passage.match(/^[^.!?]+[.!?]*/)?.[0] ?? passage).slice(0, 300);
  const about = ` It illustrates a passage in a blog post${o.title ? ` called “${o.title.slice(0, 120)}”` : ''}: show its main idea, not the post itself.`;
  const got = await postToExtracted<{ run?: unknown }>('linework', `${API}/draw`, { ask: what + about, facts: factsFrom(passage), motion: o.motion, care: 'standard' }, { timeoutMs: 30_000 }).catch(told);
  if (typeof got.run !== 'string' || !RUN.test(got.run)) throw new DrawingError('Linework did not say where the drawing is.');
  return got.run;
}

const DOING: Record<string, string> = { studying: 'Thinking of a way to show it', drawing: 'Drawing it', applying: 'Putting it in the library', paused: 'Paused in Linework' };

export async function followDrawing(run: string): Promise<DrawingRun> {
  if (!RUN.test(run)) throw new DrawingError('There is no such drawing.', 404);
  const got = await getFromExtracted<{ status?: unknown; error?: unknown; spentUsd?: unknown; drawings?: { key?: unknown; version?: unknown }[] }>('linework', `${API}/runs/${run}`, { timeoutMs: 10_000 }).catch(told);
  const status = String(got.status);
  const state = status === 'done' ? 'done' : status === 'failed' || status === 'stopped' ? 'ended' : 'going';
  const made = state === 'done' ? (got.drawings ?? []).filter((d) => typeof d.key === 'string' && KEY.test(d.key)) : [];
  const drawings = await Promise.all(made.map((d) => getFromExtracted<RawCard>('linework', `${API}/drawings/${d.key}?drawn=1`, { timeoutMs: 15_000 }).then(card))).catch(told);
  return {
    run,
    href: `/projects/linework/runs/${run}`,
    state,
    say: state === 'going' ? (DOING[status] ?? 'Working on it') : state === 'ended' ? String(got.error || 'It did not draw.').slice(0, 300) : '',
    spentUsd: Number(got.spentUsd) || 0,
    drawings: drawings.filter((c): c is DrawingCard => c !== null),
  };
}

/**
 * Whether an SVG is only a picture. Linework writes these from a parsed tree
 * that has no scripts to begin with, and the page that serves them lets none
 * run; this is the third lock, on the door where the bytes come in.
 */
export function onlyAPicture(svg: string): boolean {
  return (
    /^\s*(<\?xml[^>]*\?>\s*)?<svg[\s>]/.test(svg) &&
    !/<\s*(script|foreignObject|iframe|object|embed|image|a|audio|video|handler|!DOCTYPE|!ENTITY)[\s>/]/i.test(svg) &&
    !/\son[a-z]+\s*=/i.test(svg) &&
    !/javascript:|@import/i.test(svg) &&
    !/(href|src)\s*=\s*["'](?!#)/i.test(svg) &&
    !/url\(\s*["']?(?!#|data:font\/)/i.test(svg)
  );
}

/** One drawing copied into the post's images, with its alt text, ready to insert. */
export async function keepDrawing(o: { postId: number; key: string; version: number; as: KeepAs; alt: string }): Promise<{ url: string; mimeType: string; filename: string }> {
  if (!KEY.test(o.key)) throw new DrawingError('There is no such drawing.', 404);
  const query = new URLSearchParams({ as: o.as, v: String(o.version), w: o.as === 'png' ? '1600' : '1200' });
  const got = await requestExtracted('linework', 'GET', `${API}/drawings/${o.key}/file?${query}`, { timeoutMs: 60_000, maxBytes: MAX_BYTES }).catch(told);
  if (got.status !== 200) {
    let why = '';
    try {
      why = String((JSON.parse(got.body.toString('utf8')) as { error?: unknown }).error ?? '');
    } catch {
      /* not JSON: the status is all there is */
    }
    throw new DrawingError(why || 'Linework could not give that drawing.', got.status === 404 ? 404 : 502);
  }
  const png = o.as === 'png';
  let size: { width?: number; height?: number } = {};
  if (png) {
    if (got.body.subarray(1, 4).toString('latin1') !== 'PNG') throw new DrawingError('Linework sent something that is not a picture.');
    size = { width: got.body.readUInt32BE(16), height: got.body.readUInt32BE(20) };
  } else {
    const svg = got.body.toString('utf8');
    if (!onlyAPicture(svg)) throw new DrawingError('Linework sent something that is not only a picture, so it was not kept.');
    const box = /<svg[^>]*\swidth="(\d+)"[^>]*\sheight="(\d+)"/.exec(svg);
    if (box) size = { width: Number(box[1]), height: Number(box[2]) };
  }
  const mimeType = png ? 'image/png' : 'image/svg+xml';
  // The name says which drawing this is, so a post's pictures can be traced back.
  const filename = `linework-${o.key}-v${o.version}-${randomUUID().slice(0, 8)}.${png ? 'png' : 'svg'}`;
  const url = `/api/blog/images/${o.postId}/${filename}`;
  await saveBlogImage(String(o.postId), filename, got.body);
  // The file is kept either way: the library's row about it must not lose it.
  try {
    await recordUpload({ postId: o.postId, filename, url, mimeType, bytes: got.body.length, ...size });
    if (o.alt.trim()) await setMediaAlt(o.postId, filename, o.alt);
  } catch (err) {
    console.error('[blog linework] media library record failed for', url, err);
  }
  return { url, mimeType, filename };
}
