import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import {
  getSetting,
  setSetting,
  deleteSetting,
  clearSettingsCache,
} from '$lib/server/models/settings';
import { loadKeys } from '$lib/llm/keys';
import { ELEVENLABS_KEY_SETTING } from '$lib/jkai/media/elevenlabs-key';
import { DEFAULT_CHAT_MODEL_ID, coerceModelContext } from '$lib/constants/default-models';
import { siteDefaultBlockReason } from '$lib/server/models/capabilities';
import { isOpencodeGoModelId } from '$lib/constants/opencode-go';
import { OPENCODE_KEY_SETTING } from '$lib/server/models/opencode-go-key';
import { ANTHROPIC_KEY_SETTING } from '$lib/server/models/anthropic-key';
import { OPENCODE_LAST_REFUSAL_SETTING } from '$lib/llm/opencode-go';

export const GET: RequestHandler = async () => {
  const [chatDefault, alt, orKey] = await Promise.all([
    getSetting<{ modelId?: string }>('jkai.chat.default_model'),
    getSetting<{ modelId?: string } | null>('jkai.chat.alt_openrouter_model'),
    getSetting<{ value?: string }>('openrouter.api_key'),
  ]);
  const keysJsonHasKey = !!loadKeys().openrouterApiKey;
  const dbHasKey = !!orKey?.value;

  return json({
    chat: {
      defaultModelId: chatDefault?.modelId ?? DEFAULT_CHAT_MODEL_ID,
      altOpenRouterModelId: alt?.modelId ?? null,
    },
    openrouterKey: {
      configured: dbHasKey || keysJsonHasKey,
      source: dbHasKey ? 'db' : (keysJsonHasKey ? 'keys.json' : 'none'),
      masked: dbHasKey
        ? maskKey(orKey!.value!)
        : (keysJsonHasKey ? maskKey(loadKeys().openrouterApiKey!) : ''),
    },
  });
};

export const POST: RequestHandler = async ({ request }) => {
  const body = await request.json();
  let changed = false;

  if (body.chatDefaultModelId !== undefined) {
    if (!isValidOpenRouterId(body.chatDefaultModelId)) {
      throw error(400, 'invalid chatDefaultModelId — must be a full OpenRouter slug (vendor/model)');
    }
    // coerceModelContext, not a hardcoded provider — a `codex/*` id saved here
    // must persist as a Codex context, not an OpenRouter one that only happens
    // to be recovered correctly on read.
    const ctx = coerceModelContext({ modelId: body.chatDefaultModelId });
    // See siteDefaultBlockReason: the default has to serve tool-calling roles.
    const blocked = siteDefaultBlockReason(ctx.provider);
    if (blocked) throw error(400, blocked);
    await setSetting('jkai.chat.default_model', ctx);
    changed = true;
  }

  if (body.chatAltOpenRouterModelId !== undefined) {
    if (body.chatAltOpenRouterModelId === null) {
      // deleteSetting, not setSetting(…, null): app_settings.value is jsonb NOT
      // NULL, so the null write this used to do failed at the driver and 500ed.
      // Clearing the alt pill has therefore never worked.
      await deleteSetting('jkai.chat.alt_openrouter_model');
    } else if (isOpencodeGoModelId(body.chatAltOpenRouterModelId)) {
      // The WhatsApp groups fall back to this one and may only use OpenRouter.
      throw error(400, 'The chat alternate has to be an OpenRouter model.');
    } else if (isValidOpenRouterId(body.chatAltOpenRouterModelId)) {
      await setSetting('jkai.chat.alt_openrouter_model', { modelId: body.chatAltOpenRouterModelId });
    } else {
      throw error(400, 'invalid chatAltOpenRouterModelId');
    }
    changed = true;
  }

  if (body.braveApiKey !== undefined) {
    if (typeof body.braveApiKey !== 'string') throw error(400, 'invalid braveApiKey');
    // The search balancer's second provider. See $lib/deepdive/brave.
    await setSetting('brave.api_key', { value: body.braveApiKey });
    changed = true;
  }

  if (body.elevenlabsApiKey !== undefined) {
    if (typeof body.elevenlabsApiKey !== 'string') throw error(400, 'invalid elevenlabsApiKey');
    await setSetting(ELEVENLABS_KEY_SETTING, { value: body.elevenlabsApiKey.trim() });
  }

  if (body.opencodeApiKey !== undefined) {
    if (typeof body.opencodeApiKey !== 'string') throw error(400, 'invalid opencodeApiKey');
    const value = body.opencodeApiKey.trim();
    if (value) await setSetting(OPENCODE_KEY_SETTING, { value });
    else await deleteSetting(OPENCODE_KEY_SETTING);
    // It was about the key this one replaces.
    await deleteSetting(OPENCODE_LAST_REFUSAL_SETTING);
    changed = true;
  }

  if (body.anthropicApiKey !== undefined) {
    if (typeof body.anthropicApiKey !== 'string') throw error(400, 'invalid anthropicApiKey');
    const value = body.anthropicApiKey.trim();
    if (value) await setSetting(ANTHROPIC_KEY_SETTING, { value });
    else await deleteSetting(ANTHROPIC_KEY_SETTING);
    changed = true;
  }

  if (body.openrouterApiKey !== undefined) {
    if (typeof body.openrouterApiKey !== 'string') throw error(400, 'invalid openrouterApiKey');
    await setSetting('openrouter.api_key', { value: body.openrouterApiKey });
    changed = true;
  }

  if (changed) clearSettingsCache();
  return json({ ok: true });
};

/** OpenRouter model ids are always vendor/slug — a bare id would 400 at call
 *  time, so reject it at save time. */
function isValidOpenRouterId(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0 && v.includes('/');
}

function maskKey(k: string): string {
  if (k.length <= 8) return '****';
  return `${k.slice(0, 4)}…${k.slice(-4)}`;
}
