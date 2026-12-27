import { getHomeAssistantService } from '$lib/integrations/homeassistant/service';
import { DEVICES_TEMPLATE, summariseDevices, type DevicesPayload, type DevicesSummary } from './devices';

/** The house's kit as Home Assistant has it now: one template call. Throws when it does not answer. */
export async function readDevices(): Promise<DevicesSummary> {
  const service = getHomeAssistantService();
  if (!service.isConfigured()) throw new Error('Home Assistant is not configured on this server');
  const res = await service.renderTemplate(DEVICES_TEMPLATE);
  if (!res.success) throw new Error(res.error ?? 'template call failed');
  const raw = (res.data as { result?: unknown } | undefined)?.result ?? res.data;
  return summariseDevices((typeof raw === 'string' ? JSON.parse(raw) : raw) as DevicesPayload);
}
