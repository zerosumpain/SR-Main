import { loadKeys } from '$lib/llm/keys';
import { getSetting } from '$lib/server/models/settings';

/** Where the ElevenLabs key is saved. Not keys.json: production runs with the
 *  release directory read-only, so a key saved there was never written. */
export const ELEVENLABS_KEY_SETTING = 'elevenlabs.api_key';

/** The ElevenLabs key: the database first, then keys.json and the environment. */
export async function getElevenLabsKey(): Promise<string | undefined> {
  try {
    const saved = await getSetting<{ value?: string }>(ELEVENLABS_KEY_SETTING);
    if (saved?.value) return saved.value;
  } catch {
    // No database on this host, or it is down. Fall through to file + env.
  }
  return loadKeys().elevenlabsApiKey || undefined;
}
