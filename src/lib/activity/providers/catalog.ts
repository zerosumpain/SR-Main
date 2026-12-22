import type { ActivityProviderAdapter, ProviderManifest } from '../contracts';
import { fixtureActivityProvider } from './fixture/adapter';
import { registerActivityProvider, listActivityProviders, getActivityProvider } from './registry';
import { steamActivityProvider } from './steam/adapter.server';
import { appleMusicActivityProvider } from './apple-music/adapter.server';
import { googleTakeoutActivityProvider } from './google-takeout/adapter.server';

function catalogOnly(manifest: ProviderManifest): ActivityProviderAdapter {
  return { manifest };
}

const catalogueProviders: ActivityProviderAdapter[] = [
  steamActivityProvider,
  appleMusicActivityProvider,
  googleTakeoutActivityProvider,
  catalogOnly({
    id: 'apple_podcasts',
    name: 'Apple Podcasts',
    category: 'music_podcasts',
    description: 'Podcast listening evidence from a verified archive or future device bridge.',
    availability: 'planned',
    availabilityNote: 'Works only if the export Apple sends you holds what you listened to.',
    modes: ['import', 'device'],
    evidenceModes: ['archive_import', 'device_observation'],
    eventTypes: ['podcast.episode.played', 'podcast.episode.recently_seen'],
    dataClasses: ['metadata', 'activity'],
    scopes: [],
    supportsIncrementalSync: false,
    supportsBackfill: true,
    supportsWebhooks: false,
    requiredSecrets: [],
    policyGate: 'Check a real export for playback times before turning this on.',
  }),
  catalogOnly({
    id: 'github',
    name: 'GitHub',
    category: 'work',
    description: 'Account events and contribution activity.',
    availability: 'planned',
    availabilityNote: 'Comes after the games and music sources.',
    modes: ['oauth'],
    evidenceModes: ['provider_event'],
    eventTypes: ['code.event.observed'],
    dataClasses: ['metadata', 'activity', 'raw_content'],
    scopes: [],
    supportsIncrementalSync: true,
    supportsBackfill: true,
    supportsWebhooks: true,
    requiredSecrets: ['GITHUB_APP_ID', 'GITHUB_APP_PRIVATE_KEY'],
  }),
  catalogOnly({
    id: 'reddit_archive',
    name: 'Reddit',
    category: 'social',
    description: 'Posts, comments, votes and saved items from your account archive.',
    availability: 'planned',
    availabilityNote: 'Upload an archive for now. A live connection needs Reddit to approve it.',
    modes: ['import'],
    evidenceModes: ['archive_import'],
    eventTypes: [
      'social.post.created',
      'social.comment.created',
      'social.vote.recorded',
      'social.saved.changed',
    ],
    dataClasses: ['metadata', 'activity', 'raw_content'],
    scopes: [],
    supportsIncrementalSync: false,
    supportsBackfill: true,
    supportsWebhooks: false,
    requiredSecrets: [],
    policyGate: 'The live connection stays off until Reddit approves it.',
  }),
];

export function ensureActivityProvidersRegistered(options: { includeFixture?: boolean } = {}): void {
  for (const provider of catalogueProviders) {
    if (!getActivityProvider(provider.manifest.id)) registerActivityProvider(provider);
  }
  if (options.includeFixture && !getActivityProvider(fixtureActivityProvider.manifest.id)) {
    registerActivityProvider(fixtureActivityProvider);
  }
}

export function getCatalogProvider(id: string): ActivityProviderAdapter | null {
  ensureActivityProvidersRegistered({ includeFixture: id === fixtureActivityProvider.manifest.id });
  return getActivityProvider(id);
}

export function listCatalogProviders(): ProviderManifest[] {
  ensureActivityProvidersRegistered();
  return listActivityProviders().filter((manifest) => !manifest.hidden);
}
