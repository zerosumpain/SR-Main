import { beforeEach, describe, expect, it, vi } from 'vitest';

const notify = vi.hoisted(() => vi.fn());
vi.mock('./index', () => ({ notifyOwner: notify }));
vi.mock('$lib/server/extracted-app', () => ({ postToExtracted: vi.fn() }));
import { readDue, tick } from './money-watch';

const alert = (id: string, over = {}) => ({ id, when: 'soon', title: `About ${id}`, body: 'A sentence.', path: '/projects/spend/save', ...over });
const post = vi.fn();
const bodies = () => post.mock.calls.map((c) => c[2]);

beforeEach(() => {
  post.mockReset();
  notify.mockReset().mockResolvedValue({ raised: true });
});

describe('the money watch', () => {
  it('tells first, then says it has told', async () => {
    post.mockResolvedValueOnce({ alerts: [alert('low-1'), alert('deal-2')] }).mockResolvedValueOnce({ told: 2 });
    expect(await tick(post as never)).toEqual({ raised: 2 });
    expect(notify.mock.calls[0][0]).toMatchObject({ category: 'money', severity: 'alert', url: '/projects/spend/save', dedupeKey: 'money:low-1' });
    expect(bodies()).toEqual([{ op: 'due' }, { op: 'told', ids: ['low-1', 'deal-2'] }]);
  });
  it('leaves one that failed to be offered again, and settles one already told', async () => {
    notify.mockResolvedValueOnce({ raised: false, reason: 'error' }).mockResolvedValueOnce({ raised: false, reason: 'duplicate' });
    post.mockResolvedValueOnce({ alerts: [alert('a'), alert('b')] }).mockResolvedValueOnce({});
    expect(await tick(post as never)).toEqual({ raised: 0 });
    expect(bodies()[1]).toEqual({ op: 'told', ids: ['b'] });
  });
  it('says nothing when nothing is due, and survives the app being down', async () => {
    post.mockResolvedValueOnce({ alerts: [] });
    await tick(post as never);
    expect(bodies()).toEqual([{ op: 'due' }]);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    post.mockRejectedValueOnce(new Error('down'));
    expect(await tick(post as never)).toEqual({ raised: 0 });
    expect(notify).not.toHaveBeenCalled();
  });
  it('never sends more than a handful, or a link off the app', () => {
    expect(readDue({ alerts: [alert('a', { path: 'https://evil.example' }), alert('b', { path: '/projects/spendthrift' }), { id: 'c' }] }).map((a) => a.path)).toEqual(['/projects/spend/alerts', '/projects/spend/alerts']);
    expect(readDue(null)).toEqual([]);
  });
  it('holds a flood to four', async () => {
    post.mockResolvedValue({ alerts: Array.from({ length: 9 }, (_, i) => alert(`x${i}`)) });
    await tick(post as never);
    expect(notify).toHaveBeenCalledTimes(4);
  });
});
