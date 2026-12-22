export type WeatherCondition = 'clear' | 'cloudy' | 'fog' | 'rain' | 'snow' | 'thunderstorm';
export type DayPhase = 'night' | 'dawn' | 'day' | 'dusk';

/**
 * The site's live readings: John's vitals plus the weather where he is.
 *
 * It is public, so it holds only what a page prints: recovery, strain and sleep
 * were in it for years with nothing reading them.
 *
 * One public request (`/api/vitals/state`) serves every surface that shows a
 * live number — the landing ECG's heart rate, the site header's bpm/°C cell,
 * the JKAI hub header and the landing Vital Signs rail — so no page opens a
 * second poll for the same reading.
 */
export interface VitalsState {
  /** The default until `pulseAt` says there is a fresh reading. */
  pulse: number;
  dreaming: boolean;
  dayPhase: DayPhase;
  weather: {
    condition: WeatherCondition;
    temp: number;
    windSpeed: number;
    windDirection: number;
  };
  lastUpdated: string;
  stale: boolean;
  sources: { heartRate: boolean; weather: boolean };
  /** Obfuscated (town-level) location label. Absent until resolved. */
  town?: string;
  /**
   * When the latest heart-rate reading itself was taken, never a WHOOP
   * recovery row's time, so a page that states how old the pulse is (the
   * landing sentence) is not misled by a newer recovery score. Absent when there is no heart-rate reading, or only a
   * stale one: how long the watch has been off is not for the public feed.
   */
  pulseAt?: string;
  /**
   * The sun where he is, for the landing place view's sky: altitude in whole
   * degrees and whether it is climbing (the shape of OwnerSun in
   * $lib/landing/sun, written out here so this module does not import the
   * landing page). Worked out on the server from the position rounded to half
   * a degree; never a coordinate. Null before Home Assistant has ever given a
   * position.
   */
  sun?: { alt: number; rising: boolean } | null;
}

export const VITALS_DEFAULTS: VitalsState = {
  pulse: 60,
  dreaming: false,
  dayPhase: 'day',
  weather: { condition: 'clear', temp: 15, windSpeed: 5, windDirection: 225 },
  lastUpdated: new Date().toISOString(),
  stale: true,
  sources: { heartRate: false, weather: false },
};

/** Whole beats per minute: the reading as the watch took it, not a band around it. */
export function roundPulse(bpm: number): number {
  return Math.round(bpm);
}

export function isStale(dataAge: number): boolean {
  return dataAge > 21600;
}

export const POLL_INTERVAL = 900_000;
export const LERP_DURATION = 5000;
