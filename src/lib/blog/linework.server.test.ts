import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const lane = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), raw: vi.fn() }));
const store = vi.hoisted(() => ({ save: vi.fn(), record: vi.fn(), alt: vi.fn() }));
vi.mock('$lib/server/extracted-app', () => {
  class ExtractedAppError extends Error {
    detail?: string;
  }
  return { ExtractedAppError, getFromExtracted: lane.get, postToExtracted: lane.post, requestExtracted: lane.raw };
});
vi.mock('./image-store', () => ({ saveBlogImage: store.save }));
vi.mock('./media.server', () => ({ recordUpload: store.record, setMediaAlt: store.alt }));
import { ExtractedAppError } from '$lib/server/extracted-app';
import { askForDrawing, factsFrom, findDrawings, followDrawing, keepDrawing, onlyAPicture } from './linework.server';

const SVG = '<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" id="cb1" viewBox="0 0 720 405" width="1200" height="675"><style>@font-face{font-family:\'DM Sans\';src:url(data:font/woff2;base64,AAAA) format(\'woff2\')}</style><use href="#cb1-g-school"/><rect fill="url(#cb1-dots)"/><text>on the one hand</text></svg>';
const file = (body: string | Buffer, status = 200) => ({ status, headers: {}, body: Buffer.from(body as string) });
const keep = (o = {}) => keepDrawing({ postId: 7, key: 'canal-lock', version: 2, as: 'moving', alt: ' A lock ', ...o });

beforeEach(() => {
  for (const f of [...Object.values(lane), ...Object.values(store)]) f.mockReset().mockResolvedValue(undefined);
});
afterEach(() => vi.restoreAllMocks());

describe('keeping a drawing in a post', () => {
  it('copies the file into the post’s own images, named for the drawing, with its size and alt text', async () => {
    lane.raw.mockResolvedValue(file(SVG));
    const got = await keep();
    expect(lane.raw.mock.calls[0][2]).toBe('/projects/linework/api/v1/drawings/canal-lock/file?as=moving&v=2&w=1200');
    expect(got.url).toMatch(/^\/api\/blog\/images\/7\/linework-canal-lock-v2-[0-9a-f]{8}\.svg$/);
    expect(store.save).toHaveBeenCalledWith('7', got.filename, expect.any(Buffer));
    expect(store.record.mock.calls[0][0]).toMatchObject({ mimeType: 'image/svg+xml', width: 1200, height: 675 });
    expect(store.alt).toHaveBeenCalledWith(7, got.filename, ' A lock ');
  });
  it('keeps the picture even when its library row cannot be written', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    lane.raw.mockResolvedValue(file(SVG));
    store.record.mockRejectedValue(new Error('down'));
    expect((await keep()).url).toContain('/api/blog/images/7/');
  });
  it('refuses anything that is not only a picture, and saves nothing', async () => {
    for (const bad of ['<svg><script>alert(1)</script></svg>', '<svg onload="x()"></svg>', '<svg><a href="javascript:x()"/></svg>', '<svg><image href="https://x.example/p.png"/></svg>', '<svg><style>@import url(https://x.example)</style></svg>', '<svg><style>a{fill:url(https://x.example)}</style></svg>', '<svg><foreignObject/></svg>', '<html></html>']) {
      expect(onlyAPicture(bad), bad).toBe(false);
      lane.raw.mockResolvedValue(file(bad));
      await expect(keep()).rejects.toThrow('not only a picture');
    }
    lane.raw.mockResolvedValue(file('not a png'));
    await expect(keep({ as: 'png' })).rejects.toThrow('not a picture');
    await expect(keep({ key: '../../admin' })).rejects.toMatchObject({ status: 404 });
    expect(store.save).not.toHaveBeenCalled();
    expect(onlyAPicture(SVG)).toBe(true);
  });
  it('passes on Linework’s own reason', async () => {
    lane.raw.mockResolvedValue(file('{"error":"There is no such drawing in Linework."}', 404));
    await expect(keep()).rejects.toMatchObject({ status: 404, message: 'There is no such drawing in Linework.' });
  });
});

describe('asking for one', () => {
  it('sends the passage as facts, and lets it stand in for an empty ask', async () => {
    lane.post.mockResolvedValue({ run: 'r-1' });
    expect(await askForDrawing({ ask: '', passage: 'Water lifts the boat. The gate opens!', motion: 'moving', title: 'Locks' })).toBe('r-1');
    const sent = lane.post.mock.calls[0][2];
    expect(sent.facts).toEqual(['Water lifts the boat.', 'The gate opens!']);
    expect(sent.ask).toContain('Water lifts the boat');
    await expect(askForDrawing({ ask: ' ', passage: '', motion: 'still', title: '' })).rejects.toMatchObject({ status: 400 });
  });
  it('keeps facts within what Linework takes', () => {
    const facts = factsFrom(`${'long '.repeat(100)}. ${'One two three. '.repeat(30)}`);
    expect(facts).toHaveLength(12);
    expect(Math.max(...facts.map((f) => f.length))).toBeLessThanOrEqual(240);
  });
  it('says how it is going, and gives the drawing when it is done', async () => {
    lane.get.mockResolvedValueOnce({ status: 'studying', drawings: [] });
    expect(await followDrawing('r-1')).toMatchObject({ state: 'going', say: 'Thinking of a way to show it' });
    lane.get.mockResolvedValueOnce({ status: 'done', spentUsd: 0.4, drawings: [{ key: 'a-lock' }] }).mockResolvedValueOnce({ key: 'a-lock', version: 1, title: 'A lock', picture: '<svg/>', story: {} });
    expect(await followDrawing('r-1')).toMatchObject({ state: 'done', spentUsd: 0.4, drawings: [{ key: 'a-lock', moves: true, href: '/projects/linework/d/a-lock' }] });
    lane.get.mockResolvedValueOnce({ status: 'failed', error: 'No model.' });
    expect(await followDrawing('r-1')).toMatchObject({ state: 'ended', say: 'No model.' });
    await expect(followDrawing('../x')).rejects.toMatchObject({ status: 404 });
  });
  it('says so plainly when Linework is down', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    lane.get.mockRejectedValue(new ExtractedAppError('linework/x timed out after 4000ms'));
    await expect(findDrawings('', 0)).rejects.toMatchObject({ status: 503, message: 'Linework is not answering. Try again in a minute.' });
  });
});
