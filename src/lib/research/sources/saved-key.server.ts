/** The saved key for a source that needs one, or null. A host with no database simply has none. */
import { getSetting } from '$lib/server/models/settings';
import { sourceKey, type SourceKey } from './source-keys';

export async function savedKey(id: SourceKey['id']): Promise<string | null> {
  try {
    return (await getSetting<{ value?: string }>(sourceKey(id)!.setting))?.value || null;
  } catch {
    return null;
  }
}
