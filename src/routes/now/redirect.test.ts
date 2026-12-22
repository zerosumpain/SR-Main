import { describe, expect, it } from 'vitest';
import { load } from './+page';

const goes = (url: string) => {
  try {
    load({ url: new URL(url) } as never);
  } catch (e) {
    return e;
  }
};

describe('/now', () => {
  it('is the front page now, for good, with whatever the address asked for', () => {
    expect(goes('http://x/now')).toMatchObject({ status: 308, location: '/' });
    expect(goes('http://x/now?as=nobody&layout=x')).toMatchObject({ status: 308, location: '/?as=nobody&layout=x' });
  });
  it('ends at the same poster when followed inside the site', () => {
    expect(goes('http://x/now#walk')).toMatchObject({ location: '/#walk' });
  });
});
