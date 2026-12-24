/**
 * The OpenCode key and where its API lives.
 *
 * The key is the `opencode.api_key` app setting (saved from /admin/connections/credentials),
 * falling back to `OPENCODE_API_KEY` in the environment. It is not in keys.json
 * or `$lib/llm/keys` for the same reasons Brave's is not: that file is not
 * backed up, and five extracted apps hold that module byte for byte. SR-Main,
 * SR-Jkai-Core and SR-Workflows share the database, so one saved key serves all
 * three.
 */
import { env as dynamicEnv } from '$env/dynamic/private';
import { getSetting } from './settings';

export const OPENCODE_KEY_SETTING = 'opencode.api_key';

export async function getOpencodeApiKey(): Promise<string | undefined> {
  try {
    const v = await getSetting<{ value?: string }>(OPENCODE_KEY_SETTING);
    if (v?.value) return v.value;
  } catch {
    // No database here, or it is down. Fall through to the environment.
  }
  return dynamicEnv.OPENCODE_API_KEY || process.env.OPENCODE_API_KEY || undefined;
}

/**
 * Root of the Go API. Chat is `/openai/v1` under it and the usage reading is
 * `/v1/usage`.
 *
 * An environment variable and never a setting, as with the Codex bridge's
 * address: prompts and the key are sent here, so a typo in an admin field must
 * not be able to send them somewhere else.
 */
export function getOpencodeGoBaseUrl(): string {
  return (process.env.OPENCODE_GO_BASE_URL || 'https://opencode.ai/inference/go').replace(/\/+$/, '');
}

/** How this site names itself to OpenCode. Generic on purpose: it says what
 *  kind of client is calling and nothing about whose. */
export const OPENCODE_USER_AGENT = 'personal-assistant/1.0';
