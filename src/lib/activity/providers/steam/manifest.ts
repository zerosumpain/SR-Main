import type { ProviderManifest } from '../../contracts';

export const steamManifest: ProviderManifest = {
  id: 'steam',
  name: 'Steam',
  category: 'games',
  description: 'Games, achievements and playtime changes.',
  availability: 'beta',
  availabilityNote:
    'Steam gives total hours only, so jkai can tell that you played between two syncs, not exactly when.',
  modes: ['openid'],
  evidenceModes: ['provider_event', 'provider_snapshot', 'inferred_delta'],
  eventTypes: ['game.playtime.changed', 'game.achievement.unlocked', 'game.library.observed'],
  dataClasses: ['metadata', 'activity'],
  scopes: [],
  supportsIncrementalSync: true,
  supportsBackfill: true,
  supportsWebhooks: false,
  requiredSecrets: ['STEAM_WEB_API_KEY'],
};
