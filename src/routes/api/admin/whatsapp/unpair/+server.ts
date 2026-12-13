import { json, type RequestHandler } from '@sveltejs/kit';
import { env } from '$env/dynamic/private';
import { getWhatsAppService } from '$lib/integrations/whatsapp/service';
import { ownsWhatsAppSession } from '$lib/server/service-role';
import { whatsappBridgeHeaders, whatsappBridgeUrl } from '$lib/config/whatsapp-bridge';

/**
 * Unpair WhatsApp: log the site out of whichever account it is linked to,
 * archive the session, and let the worker offer a fresh QR.
 *
 * Exists because the session was once paired to the wrong account and nothing
 * short of a shell on the VPS could undo it. Same routing as ../qr: the web app
 * is normally delegated, so this asks the process that holds the socket.
 * Owner-only via the /api gate in hooks.server.ts.
 */
export const POST: RequestHandler = async () => {
  const bridgeUrl = !ownsWhatsAppSession() ? (whatsappBridgeUrl(env) ?? '') : '';

  if (bridgeUrl) {
    const base = bridgeUrl.replace(/\/+$/, '');
    try {
      const res = await fetch(`${base}/unpair`, {
        method: 'POST',
        headers: whatsappBridgeHeaders(env),
        signal: AbortSignal.timeout(15000),
      });
      const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
      if (!res.ok) {
        return json({ error: (body.error as string) ?? `worker answered ${res.status}` }, { status: 502 });
      }
      return json(body);
    } catch (err) {
      return json({ error: err instanceof Error ? err.message : 'worker unreachable' }, { status: 502 });
    }
  }

  try {
    return json(await getWhatsAppService().unpair());
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : 'unpair failed' }, { status: 500 });
  }
};
