/**
 * The site's own key for Anthropic's API, saved from /admin/connections/credentials
 * as OpenCode's is (see ./opencode-go-key for why not keys.json). Only the mail
 * review uses it. The WhatsApp groups have a key of their own in the environment.
 */
import { getSetting } from './settings';

export const ANTHROPIC_KEY_SETTING = 'anthropic.api_key';

export async function getAnthropicApiKey(): Promise<string | undefined> {
  const v = await getSetting<{ value?: string }>(ANTHROPIC_KEY_SETTING).catch(() => null);
  return v?.value || undefined;
}
