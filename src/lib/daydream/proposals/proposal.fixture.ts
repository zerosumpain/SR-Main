import type { Proposal } from './proposal';

/** Invented, for the tests. */
export const proposal: Proposal = {
  title: 'Name the bike on the house insurance', recommendation: 'Ask them to add it before it renews.', reasons: [{ point: 'One item is covered up to £2,000', from: 'The policy', url: null }, { point: 'It cost £4,650.', from: 'The receipt', url: 'https://shop.example/r' }],
  against: 'It puts the premium up.', options: [{ name: 'Name it', gist: '£40 a year', picked: true }], unsure: '', gain: '£2,650', effort: '5 minutes', by: '2027-01-14', steps: [{ who: 'you', text: 'Photograph the frame number' }, { who: 'jkai', text: 'Send that email' }], prepared: null,
};
