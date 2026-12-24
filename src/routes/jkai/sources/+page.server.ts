import { fail } from '@sveltejs/kit';
import type { Actions, PageServerLoad } from './$types';
import { requireOwnerActivityPrincipal } from '$lib/activity/principal.server';
import { getActivityFeatureState } from '$lib/activity/providers/catalog.server';
import { listActivityConnections } from '$lib/activity/store/connections.server';
import { ActivityFlagError, setActivityFabricEnabled, setActivityProviderEnabled } from '$lib/activity/providers/flags.server';
import { publicActivityConnection } from '$lib/activity/public.server';
import {
  getLatestActivityOnboardingSession,
  publicActivityOnboardingSession,
} from '$lib/activity/store/onboarding.server';

export const load: PageServerLoad = async (event) => {
  const principal = await requireOwnerActivityPrincipal(event);
  const [feature, connections, onboarding] = await Promise.all([
    getActivityFeatureState(),
    listActivityConnections(principal.id),
    getLatestActivityOnboardingSession(principal.id),
  ]);
  return {
    ...feature,
    connections: connections.map(publicActivityConnection),
    onboarding: onboarding ? publicActivityOnboardingSession(onboarding) : null,
  };
};

/** The switches: every source at once, and one at a time. The guided setup can only turn one on. */
export const actions: Actions = {
  setFabric: async (event) => {
    await requireOwnerActivityPrincipal(event);
    await setActivityFabricEnabled((await event.request.formData()).get('enabled') === 'true');
    return { ok: true };
  },
  setProvider: async (event) => {
    await requireOwnerActivityPrincipal(event);
    const form = await event.request.formData();
    try {
      await setActivityProviderEnabled(String(form.get('provider') ?? ''), form.get('enabled') === 'true');
    } catch (error) {
      if (error instanceof ActivityFlagError) {
        return fail(error.code === 'provider_not_found' ? 404 : 409, { ok: false, error: error.message });
      }
      throw error;
    }
    return { ok: true };
  },
};
