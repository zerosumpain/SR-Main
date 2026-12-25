import { readSmallApps } from './small-apps';

export const SMALL_APPS = readSmallApps(import.meta.glob<string>('./apps/*.html', { query: '?raw', import: 'default', eager: true }));

export const smallApp = (slug: string) => SMALL_APPS.find((a) => a.slug === slug);
