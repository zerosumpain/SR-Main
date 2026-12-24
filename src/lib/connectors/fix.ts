/**
 * How each connection is really repaired, worked out from what the watcher
 * wrote down about it.
 *
 * Three kinds of answer, and only one of them is a form. A form is offered
 * only where a key or a password typed into it ends the fault, and what is
 * typed is tried against the service before it replaces anything
 * (`repair.server.ts`). Where the repair is a sign-in or a setting on somebody's
 * page, that page is the answer. Where there is nothing to press, it says so
 * and offers no button, because a button that cannot help is worse than none.
 *
 * Read from the mark at the moment it is asked for, never stored with it, so a
 * change here reaches a connection that is already broken. PURE.
 */

import type { KeyForm } from '$lib/secrets/key-form';
import { getManualCredentialSpec } from '$lib/integrations/manual-credentials';
import { absoluteUrl, type NeedsAttentionItem } from './watch-core';

export interface ConnectionFix {
  /** Typing a new key or password here repairs it. The same form jkai's own key requests use. */
  form?: KeyForm;
  /** Only this page can repair it. */
  web?: { url: string; label: string };
  /** What to do, or why there is nothing to press. */
  note?: string;
}

/** What to know about the item to say how it is repaired. */
export type FixInput = Pick<NeedsAttentionItem, 'id' | 'label' | 'status' | 'detail' | 'fixHint' | 'fixUrl'>;

/** The service answered, and the answer was "not with that". */
const TURNED_DOWN = /\b40[13]\b|unauthori[sz]ed|forbidden|invalid[ _-](?:credentials|api[ _-]key)/i;

const page = (path: string, label: string): { url: string; label: string } => ({ url: absoluteUrl(path), label });

const COMES_BACK = 'There is nothing to change here. The site looks again every half hour and this clears by itself once it answers.';

function appleCalendar(item: FixInput): ConnectionFix {
  // Its last test failed for some other reason, usually Apple not answering.
  if (!TURNED_DOWN.test(item.detail) && !/principalUrl/i.test(item.detail)) {
    return {
      web: page('/admin/connections', 'Test it again'),
      note: 'Apple did not turn the password down, so it is probably still good. Testing it again is enough.',
    };
  }
  const spec = getManualCredentialSpec('apple-calendar');
  return {
    form: {
      id: item.id,
      title: 'New Apple Calendar password',
      why: 'Apple has stopped accepting the password the site reads your calendars with. That happens to every one of these when your Apple password changes.',
      where: 'caldav.icloud.com',
      fields: [
        { name: 'password', label: 'App-specific password', secret: true, hint: 'Sixteen letters in four groups. Not your normal Apple password.' },
        { name: 'username', label: 'Apple ID', secret: false, hint: 'Leave empty to keep the one it uses now.', optional: true },
      ],
      note: 'Make a new one on Apple’s site under Sign-In and Security. It is tried with Apple before it is saved.',
      ...(spec?.helpUrl ? { link: spec.helpUrl } : {}),
      connection: item.id,
    },
  };
}

function openRouter(item: FixInput): ConnectionFix {
  if (/credit remaining/i.test(item.detail)) {
    return {
      web: { url: 'https://openrouter.ai/settings/credits', label: 'Top up OpenRouter' },
      note: 'The key is fine. The account behind it has almost run out of credit.',
    };
  }
  const missing = /no API key/i.test(item.detail);
  if (!missing && !TURNED_DOWN.test(item.detail)) return { note: `OpenRouter is not answering. ${COMES_BACK}` };
  return {
    form: {
      id: item.id,
      title: 'New OpenRouter key',
      why: missing ? 'The site has no OpenRouter key, so nothing that needs a model can run.' : 'OpenRouter has stopped accepting the key the site runs its models with.',
      where: 'openrouter.ai',
      fields: [{ name: 'key', label: 'OpenRouter key', secret: true, hint: 'Starts with sk-or-' }],
      note: 'It is tried with OpenRouter before it is saved.',
      link: 'https://openrouter.ai/settings/keys',
      connection: item.id,
    },
  };
}

function homeAssistant(item: FixInput): ConnectionFix {
  if (!TURNED_DOWN.test(item.detail)) {
    return { note: `The site cannot reach Home Assistant, which is usually the internet at home or Tailscale. ${COMES_BACK}` };
  }
  return {
    form: {
      id: item.id,
      title: 'New Home Assistant token',
      why: 'Home Assistant has stopped accepting the token the site uses.',
      where: 'your Home Assistant',
      fields: [
        { name: 'token', label: 'Long-lived access token', secret: true, hint: 'In Home Assistant, open your profile, then Security. It is at the bottom.' },
      ],
      note: 'It is tried with Home Assistant before it is saved.',
      connection: item.id,
    },
  };
}

function elevenLabs(item: FixInput): ConnectionFix {
  if (!TURNED_DOWN.test(item.detail)) return { note: `ElevenLabs is not answering. ${COMES_BACK}` };
  return {
    form: {
      id: item.id,
      title: 'New ElevenLabs key',
      why: 'ElevenLabs has stopped accepting the key jkai makes spoken audio with.',
      where: 'api.elevenlabs.io',
      fields: [{ name: 'key', label: 'ElevenLabs key', secret: true }],
      note: 'It is tried with ElevenLabs before it is saved.',
      link: 'https://elevenlabs.io/app/settings/api-keys',
      connection: item.id,
    },
  };
}

/** Google's consent, which it refuses to show inside an app. */
function gmail(item: FixInput): ConnectionFix {
  return {
    web: page('/api/gmail/connect', 'Sign in to Google'),
    note:
      item.status === 'auth_expired'
        ? 'Sign in with the same address. That repairs this account and does not add another.'
        : 'Google may only be slow to answer. If this is still here in an hour, sign in again with the same address.',
  };
}

function whoop(item: FixInput): ConnectionFix {
  if (/\bapplication\b/i.test(item.detail) && /\binactive\b/i.test(item.detail)) {
    return {
      web: { url: 'https://developer.whoop.com/', label: 'Open Whoop’s settings' },
      note: 'Signing in again will not help. Whoop has switched off the app the site signs in as, and it is switched back on in its developer settings.',
    };
  }
  if (item.status === 'auth_expired' || /refreshing it failed/i.test(item.detail)) {
    return { web: page('/api/health/whoop/connect', 'Sign in to Whoop'), note: 'Whoop has to be asked again, and only its own page can do that.' };
  }
  return { web: page('/admin/connections#whoop', 'Try the sync again'), note: 'You are still signed in to Whoop. It was the last sync that failed.' };
}

function whatsApp(item: FixInput): ConnectionFix {
  if (/unreachable/i.test(item.detail)) {
    return { note: 'The part of the site that holds the WhatsApp link has stopped, and nothing here can start it. It has to be looked at on the server.' };
  }
  return {
    web: page('/whatsapp/connection', 'Open the pairing page'),
    note: 'WhatsApp is linked by pointing this phone’s camera at a code, so open the page on another screen. Then in WhatsApp go to Settings and Linked devices.',
  };
}

const EXACT: Record<string, (item: FixInput) => ConnectionFix> = {
  openrouter: openRouter,
  'home-assistant': homeAssistant,
  elevenlabs: elevenLabs,
  whoop,
  whatsapp: whatsApp,
  'google-calendar': (item) => ({ web: page('/api/gmail/connect', 'Sign in to Google'), note: `Allow ${item.label} when Google asks.` }),
  'google-drive': (item) => ({ web: page('/api/gmail/connect', 'Sign in to Google'), note: `Allow ${item.label} when Google asks.` }),
  'apple-health': () => ({ note: 'Nothing has arrived from this iPhone for two days. Sync it from Apple Health in Settings.' }),
  'ha-sensors': () => ({ note: 'Home Assistant is answering but its sensors have stopped reporting to it, so this is put right in Home Assistant.' }),
  tavily: () => ({ note: 'This key is kept in the server’s own settings file, so it can only be changed there.' }),
};

const BY_PREFIX: Array<[string, (item: FixInput) => ConnectionFix]> = [
  ['integration:apple-calendar:', appleCalendar],
  ['gmail:', gmail],
  [
    'oauth:',
    () => ({
      web: page('/admin/connections/credentials', 'Open the key register'),
      note: 'The sign-in is stored, but the entry that points at it is missing. It is added on the site.',
    }),
  ],
];

/** How to repair this connection. Anything new falls back to the page its probe named. */
export function fixFor(item: FixInput): ConnectionFix {
  const how = Object.hasOwn(EXACT, item.id) ? EXACT[item.id] : BY_PREFIX.find(([prefix]) => item.id.startsWith(prefix))?.[1];
  if (how) return how(item);
  return { web: { url: item.fixUrl, label: 'Fix it on the site' }, ...(item.fixHint ? { note: item.fixHint } : {}) };
}
