import type { PageLoad } from './$types';

// The owner's desk and his banner are chunks of their own, with their styles
// inside them, asked for only when the server sent something to put in them: a
// visitor's browser is never told that they exist.
export const load: PageLoad = async ({ data }) => {
  const [Desk, Banner] = data.desk
    ? await Promise.all([
        import('$lib/components/desk/Desk.svelte').then((m) => m.default, () => null),
        import('$lib/components/landing/AccountSyncBanner.svelte').then((m) => m.default, () => null),
      ])
    : [null, null];
  return { ...data, Desk, Banner };
};
