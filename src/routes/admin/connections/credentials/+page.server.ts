import type { PageServerLoad } from './$types';
import { getKeysStatus, loadKeys } from '$lib/llm/keys';
import { getSetting } from '$lib/server/models/settings';
import { getElevenLabsKey } from '$lib/jkai/media/elevenlabs-key';
import { BRAVE_KEY_SETTING, getBraveApiKey } from '$lib/deepdive/brave';
import { OPENCODE_KEY_SETTING, getOpencodeApiKey } from '$lib/server/models/opencode-go-key';
import { getAnthropicApiKey } from '$lib/server/models/anthropic-key';
import { listCredentials } from '$lib/integrations/credentials';
import { listIntegrationAdapters } from '$lib/integrations/registry';
import { getManualCredentialSpec } from '$lib/integrations/manual-credentials';
import { listRefSources, listSecrets } from '$lib/secrets/registry';
import { CREDENTIAL_REQUEST_SPECS } from '$lib/secrets/credential-requests';
import { SOURCE_KEYS } from '$lib/research/sources/source-keys';
import { savedKey } from '$lib/research/sources/saved-key.server';
import { truelayerAuthorizationUrl } from '$lib/secrets/oauth-refresh';

// Every key the site holds, from its three stores. Owner only: the route is not
// in the access catalogue, and must not be. No value crosses to the browser:
// the first group is booleans, `listCredentials` leaves the payload out, and
// `listSecrets` returns SecretMeta, which has no value by construction.

/** The site's own keys: which are set, and where each one is read from. */
async function siteKeys() {
  const status = await getKeysStatus();
  // OpenRouter key can live in app_settings (preferred) or keys.json — surface source.
  const [dbOpenrouter, elevenlabsKey, braveKey, dbBrave, opencodeKey, dbOpencode, anthropicKey] = await Promise.all([
    getSetting<{ value?: string }>('openrouter.api_key'),
    getElevenLabsKey(),
    getBraveApiKey(),
    getSetting<{ value?: string }>(BRAVE_KEY_SETTING),
    getOpencodeApiKey(),
    getSetting<{ value?: string }>(OPENCODE_KEY_SETTING),
    getAnthropicApiKey(),
  ]);
  return {
    ...status,
    openrouterSource: dbOpenrouter?.value ? 'db' : loadKeys().openrouterApiKey ? 'keys.json' : 'none',
    elevenlabsConfigured: !!elevenlabsKey,
    braveConfigured: !!braveKey,
    braveSource: dbBrave?.value ? 'db' : braveKey ? 'env' : 'none',
    anthropicConfigured: !!anthropicKey,
    opencodeConfigured: !!opencodeKey,
    opencodeSource: dbOpencode?.value ? 'db' : opencodeKey ? 'env' : 'none',
  };
}

// The same catalogue `request_credential` uses, flattened for the quick-add
// form. Only labels and binding facts cross to the browser — a spec has never
// held a value. This is what makes a multi-row credential (an OAuth provider's
// vault row PLUS the ref row that mints from it) a single correct action rather
// than two hand-assembled saves that can be done in the wrong order.
const credentialSpecs = Object.values(CREDENTIAL_REQUEST_SPECS).map((spec) => ({
  provider: spec.provider,
  title: spec.title,
  helpUrl: spec.helpUrl,
  assemble: spec.assemble,
  fields: spec.fields,
  handle: spec.binding.handle,
  hosts: spec.binding.allowedHosts,
  companions: (spec.companions ?? []).map((c) => ({ handle: c.handle, hosts: c.allowedHosts })),
}));

export const load: PageServerLoad = async () => {
  const [keys, credentials, secrets, truelayerLink] = await Promise.all([
    siteKeys(),
    listCredentials(),
    listSecrets().catch(() => []),
    // The bank consent link for the TrueLayer reconnect form; null when the
    // truelayer-oauth row is not stored. Reads only the client_id.
    truelayerAuthorizationUrl().catch(() => null),
  ]);
  const adapters = listIntegrationAdapters().map((a) => ({
    integrationType: a.integrationType,
    hasOauth: !!a.oauthSpec,
    hasOptions: !!a.resolveOptions,
    hasTest: !!a.testCredential,
    manualCredential: getManualCredentialSpec(a.integrationType) ?? null,
  }));
  const grouped: Record<string, typeof credentials> = {};
  for (const c of credentials) {
    (grouped[c.integrationType] ??= []).push(c);
  }
  const sourceKeysSet = Object.fromEntries(await Promise.all(SOURCE_KEYS.map(async (k) => [k.id, !!(await savedKey(k.id))] as const)));
  return { keys, sourceKeysSet, grouped, adapters, secrets, refSources: listRefSources(), credentialSpecs, truelayerLink };
};
