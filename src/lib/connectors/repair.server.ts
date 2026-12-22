/**
 * Put right a connection that somebody can put right by typing a key.
 *
 * What was typed is TRIED FIRST, against the service itself, and replaces what
 * is stored only if the service takes it. The website's older route saves and
 * then tests, which is fine on a page that shows the result beside the box; a
 * phone form that closes on "saved" must not have swapped a working password
 * for a mistyped one.
 *
 * Only a connection the watcher has written down as broken can be repaired
 * here, and the form is built again from that record (`fixFor`), so a request
 * decides nothing but what is in the boxes.
 *
 * Nothing in this file returns, throws or logs what was typed, or a service's
 * own words about it.
 */

import { eq } from 'drizzle-orm';
import { db } from '$lib/db';
import { homeAssistantConfig } from '$lib/db/schema';
import { failureKind } from '$lib/secrets/key-requests.server';
import { typedFields } from '$lib/secrets/key-form';
import { emit as emitPlatformEvent } from '$lib/events/platform-bus';
import { fixFor } from './fix';
import { eventPayload, isConfirmed, toAttentionItem } from './watch-core';
import { clearMarks, readMarks } from './watch-store';

/** Longer than any of these services takes, shorter than a phone waits. */
const TRY_MS = 15_000;

export type RepairAnswer = { ok: true; text: string } | { ok: false; status: 400 | 404 | 409 | 422 | 500 | 502; error: string };

/** What the service made of it. `ok` carries how to keep it and what to say. */
type Tried =
  | { ok: true; save: () => Promise<void>; text: string; /** It works, and something else is still wrong. */ stillBroken?: boolean }
  | { ok: false; status: 404 | 422 | 502; error: string };

const turnedDown = (who: string, more = ''): Tried => ({
  ok: false,
  status: 422,
  error: `${who} did not accept that, so nothing was changed.${more ? ` ${more}` : ''}`,
});
const noAnswer = (who: string): Tried => ({
  ok: false,
  status: 502,
  error: `${who} did not answer, so it could not be tried and nothing was changed. Try again in a minute.`,
});

/** Give up on `work` after a while. A client with no timeout of its own is left to finish unheard. */
function within<T>(work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timed out')), TRY_MS);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

async function appleCalendar(key: string, typed: Record<string, string>): Promise<Tried> {
  const id = key.slice('integration:apple-calendar:'.length);
  const [{ getCredential, updateCredential }, { buildManualPayload, getManualCredentialSpec }, { icloudCalendars }] = await Promise.all([
    import('$lib/integrations/credentials'),
    import('$lib/integrations/manual-credentials'),
    import('$lib/integrations/apple-caldav'),
  ]);
  const current = await getCredential<'basic'>(id);
  if (!current || current.kind !== 'basic') return { ok: false, status: 404, error: 'That calendar account is not connected any more.' };
  const built = buildManualPayload(getManualCredentialSpec('apple-calendar')!, typed, { ...current.payload });
  if ('error' in built) return { ok: false, status: 422, error: 'Type the new password.' };
  const payload = built.payload as { username: string; password: string };

  let calendars: number;
  try {
    calendars = (await within(icloudCalendars(payload))).length;
  } catch (err) {
    const said = err instanceof Error ? err.message : '';
    if (/invalid credentials|\b401\b/i.test(said)) {
      return turnedDown('Apple', 'Check it is an app-specific password for the same Apple ID, and not your normal one.');
    }
    // An Apple ID nobody has, or Apple itself in trouble: the client cannot tell them apart.
    if (/principalUrl|homeUrl|\b403\b/i.test(said)) {
      return turnedDown('Apple', 'Check the Apple ID and the password. If both are right, Apple may be having trouble, so try again later.');
    }
    return noAnswer('Apple');
  }
  return {
    ok: true,
    text: calendars === 1 ? 'Apple accepted it. Your calendar is back.' : `Apple accepted it. Your ${calendars} calendars are back.`,
    save: () => updateCredential(id, { payload, lastTestedAt: new Date(), lastTestStatus: 'ok', lastTestError: null }),
  };
}

/** Save a key that lives in the site's settings, where every process reads it within half a minute. */
async function keepSetting(name: string, value: string): Promise<void> {
  const { setSetting } = await import('$lib/server/models/settings');
  await setSetting(name, { value });
}

async function openRouter(_key: string, typed: Record<string, string>): Promise<Tried> {
  let res: Response;
  let body: { data?: { total_credits?: number; total_usage?: number } } | null;
  try {
    // The same question the connector's own check asks, so a key saved here is one that check accepts.
    res = await fetch('https://openrouter.ai/api/v1/credits', {
      headers: { Authorization: `Bearer ${typed.key}` },
      signal: AbortSignal.timeout(TRY_MS),
    });
    body = (await res.json().catch(() => null)) as typeof body;
  } catch (err) {
    // `fetch` refuses a key with a line break or a stray symbol in it, before it asks anybody.
    return err instanceof TypeError && !(err as { cause?: unknown }).cause ? turnedDown('OpenRouter') : noAnswer('OpenRouter');
  }
  if (res.status === 401 || res.status === 403) return turnedDown('OpenRouter', 'Copy the whole key again.');
  if (!res.ok || !body?.data) return noAnswer('OpenRouter');
  const left = (body.data.total_credits ?? 0) - (body.data.total_usage ?? 0);
  const poor = left <= 1;
  return {
    ok: true,
    stillBroken: poor,
    text: poor
      ? `Saved, and OpenRouter accepts it, but that account has only $${Math.max(0, left).toFixed(2)} left. Top it up or models will still stop.`
      : `OpenRouter accepted it. There is $${left.toFixed(2)} of credit behind it.`,
    save: () => keepSetting('openrouter.api_key', typed.key),
  };
}

async function elevenLabs(_key: string, typed: Record<string, string>): Promise<Tried> {
  let res: Response;
  let said: string;
  try {
    res = await fetch('https://api.elevenlabs.io/v1/user/subscription', {
      headers: { 'xi-api-key': typed.key },
      signal: AbortSignal.timeout(TRY_MS),
    });
    said = await res.text().catch(() => '');
  } catch (err) {
    return err instanceof TypeError && !(err as { cause?: unknown }).cause ? turnedDown('ElevenLabs') : noAnswer('ElevenLabs');
  }
  // A key limited to speech may not read the account. It is still a good key.
  const good = res.ok || (res.status < 500 && /missing_permissions/.test(said));
  if (!good) return res.status === 401 || res.status === 403 ? turnedDown('ElevenLabs', 'Copy the whole key again.') : noAnswer('ElevenLabs');
  const { ELEVENLABS_KEY_SETTING } = await import('$lib/jkai/media/elevenlabs-key');
  return { ok: true, text: 'ElevenLabs accepted it. jkai can speak again.', save: () => keepSetting(ELEVENLABS_KEY_SETTING, typed.key) };
}

async function homeAssistant(_key: string, typed: Record<string, string>): Promise<Tried> {
  const [cfg] = await db
    .select({ url: homeAssistantConfig.url })
    .from(homeAssistantConfig)
    .where(eq(homeAssistantConfig.id, 'default'))
    .limit(1);
  if (!cfg?.url) return { ok: false, status: 404, error: 'The site has no Home Assistant address stored.' };
  const { getHomeAssistantService, HomeAssistantService } = await import('$lib/integrations/homeassistant/service');
  const answer = await new HomeAssistantService(cfg.url, typed.token).testConnection();
  if (!answer.success) return /\b40[13]\b/.test(answer.error ?? '') ? turnedDown('Home Assistant', 'Copy the whole token again.') : noAnswer('Home Assistant');
  return {
    ok: true,
    text: 'Home Assistant accepted it.',
    save: async () => {
      await db.update(homeAssistantConfig).set({ token: typed.token, updatedAt: new Date() }).where(eq(homeAssistantConfig.id, 'default'));
      // This process at once. The others pick it up the next time the old one is refused.
      getHomeAssistantService().setConfig(cfg.url, typed.token);
    },
  };
}

const TRY: Array<[RegExp, (key: string, typed: Record<string, string>) => Promise<Tried>]> = [
  [/^integration:apple-calendar:/, appleCalendar],
  [/^openrouter$/, openRouter],
  [/^elevenlabs$/, elevenLabs],
  [/^home-assistant$/, homeAssistant],
];

/** Try what was typed, keep it if it works, and say plainly which. Never throws. */
export async function repairConnection(input: { connection: string; fields: unknown }): Promise<RepairAnswer> {
  try {
    const mark = (await readMarks()).get(input.connection);
    if (!mark || !isConfirmed(mark)) {
      return { ok: false, status: 409, error: 'That connection is not waiting for anything now, so nothing was changed.' };
    }
    const form = fixFor(toAttentionItem(mark)).form;
    const attempt = TRY.find(([key]) => key.test(mark.key))?.[1];
    if (!form || !attempt) return { ok: false, status: 409, error: 'That one is not repaired by typing a key.' };
    const typed = typedFields(form, input.fields);
    if (!typed.ok) return { ok: false, status: 400, error: typed.error };

    const tried = await attempt(mark.key, typed.fields);
    if (!tried.ok) return tried;
    await tried.save();

    if (!tried.stillBroken) {
      // It has just been seen to work, so it stops asking now rather than at the
      // watcher's next look. Saved is saved: a failure here is that look's to mend.
      await clearMarks([mark.key]).catch((err) => console.error(`[connectors] ${mark.key} was repaired but is still listed (${failureKind(err)})`));
      emitPlatformEvent('connector.recovered', eventPayload(mark), { source: 'connector-repair' });
    }
    return { ok: true, text: tried.text };
  } catch (err) {
    console.error(`[connectors] a repair failed (${failureKind(err)})`);
    return { ok: false, status: 500, error: 'It could not be saved just now. Try again in a minute.' };
  }
}
