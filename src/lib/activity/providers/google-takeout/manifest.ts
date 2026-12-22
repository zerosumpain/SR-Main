import type { ProviderManifest } from '../../contracts';

export const googleTakeoutManifest: ProviderManifest = {
  id: 'youtube_takeout',
  name: 'YouTube Music',
  category: 'music_podcasts',
  description: 'YouTube and YouTube Music history from an archive you export.',
  availability: 'planned',
  availabilityNote: 'Upload only: YouTube does not share watch history any other way.',
  modes: ['import'],
  evidenceModes: ['archive_import'],
  eventTypes: ['media.video.watched', 'media.track.listened'],
  dataClasses: ['metadata', 'activity'],
  scopes: [],
  supportsIncrementalSync: false,
  supportsBackfill: true,
  supportsWebhooks: false,
  requiredSecrets: [],
  policyGate:
    'Check one real archive before turning this on.',
};
