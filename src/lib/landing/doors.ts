// Where the landing page's "what runs while I'm not looking" doors open. The
// owner goes straight to the thing; everyone else, who would only meet the
// sign-in page there, goes to the engine room that explains it.
//
// `reload` marks a page another app serves: a client-side navigation would ask
// this one for its data and get a 404.
export interface Door {
  href: string;
  reload?: true;
}

export function restDoors(owner: boolean | undefined): Record<'workflows' | 'jkai' | 'family', Door> {
  return {
    workflows: owner ? { href: '/jkai/canvas', reload: true } : { href: '/projects/engine-room' },
    jkai: owner ? { href: '/jkai', reload: true } : { href: '/projects/engine-room' },
    family: { href: '/projects/engine-room/app' },
  };
}

/** The owner's way on from Daydream, in place of the page that explains it. */
export const OWNER_DAYDREAMS = { href: '/jkai/daydreams', text: 'Open today’s daydreams' } as const;
