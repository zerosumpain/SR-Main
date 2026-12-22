import { describe, expect, it } from 'vitest';
import { findSavedPlace, journeyFigures, profileFor } from './travel';

const places = [
  { label: 'Our House', isHome: true, lat: 1, lon: 1 },
  { label: 'The Gym', isHome: false, lat: 2, lon: 2 },
  { label: null, isHome: false, lat: 3, lon: 3 },
];

describe('travel_time', () => {
  it('knows home and saved places by name, and leaves the rest to the map', () => {
    expect(findSavedPlace('home', places)?.lat).toBe(1);
    expect(findSavedPlace('', places)?.lat).toBe(1);
    expect(findSavedPlace('gym', places)?.lat).toBe(2);
    expect(findSavedPlace('gym in York', places)).toBeNull();
  });

  it('gives round figures', () => {
    expect(journeyFigures(134.6, 160_934)).toEqual({ minutes: 135, duration: '2 h 15 min', miles: 100 });
    expect(journeyFigures(0.2, 800)).toEqual({ minutes: 1, duration: '1 min', miles: 0.5 });
  });

  it('drives unless asked to walk', () => {
    expect(profileFor('')).toBe('driving-car');
    expect(profileFor('walking')).toBe('foot-walking');
  });
});
