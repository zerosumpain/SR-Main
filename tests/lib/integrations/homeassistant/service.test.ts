import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockFetch = vi.fn();
vi.stubGlobal('fetch', mockFetch);

vi.mock('$lib/db', () => ({
  db: {
    select: vi.fn().mockReturnValue({
      from: vi.fn().mockReturnValue({
        where: vi.fn().mockReturnValue({
          limit: vi.fn().mockResolvedValue([]),
        }),
      }),
    }),
    insert: vi.fn().mockReturnValue({
      values: vi.fn().mockReturnValue({
        onConflictDoUpdate: vi.fn().mockResolvedValue(undefined),
      }),
    }),
    update: vi.fn().mockReturnValue({
      set: vi.fn().mockReturnValue({
        where: vi.fn().mockResolvedValue(undefined),
      }),
    }),
  },
}));

vi.mock('$lib/db/schema', () => ({
  homeAssistantConfig: { id: 'id' },
}));

import { HomeAssistantService } from '$lib/integrations/homeassistant/service';

describe('HomeAssistantService', () => {
  let service: HomeAssistantService;

  beforeEach(() => {
    vi.clearAllMocks();
    service = new HomeAssistantService('http://localhost:8123', 'test-token');
  });

  it('encodes history times, so a +00:00 offset does not arrive as a space', async () => {
    mockFetch.mockResolvedValueOnce({ ok: true, headers: { get: () => 'application/json' }, json: () => Promise.resolve([]) });
    await service.getHistory('sun.sun', '2026-12-21T00:00:00+00:00', '2026-12-22T00:00:00+00:00');
    expect(mockFetch.mock.calls[0][0]).toBe(
      'http://localhost:8123/api/history/period/2026-12-21T00%3A00%3A00%2B00%3A00?filter_entity_id=sun.sun&end_time=2026-12-22T00%3A00%3A00%2B00%3A00',
    );
  });

  it('takes up the stored token when the one it holds is refused, and asks once more', async () => {
    const refused = { ok: false, status: 401, statusText: 'Unauthorized' };
    const fine = { ok: true, headers: { get: () => 'application/json' }, json: () => Promise.resolve({ state: 'on' }) };
    const stored = vi.fn().mockResolvedValue({ url: 'http://ha:8123', token: 'new-token' });
    const shared = new HomeAssistantService('http://localhost:8123', 'old-token', stored);
    mockFetch.mockResolvedValueOnce(refused).mockResolvedValueOnce(fine).mockResolvedValueOnce(refused);
    expect((await shared.queryState('light.a')).success).toBe(true);
    expect(mockFetch.mock.calls.map(([url, init]) => [url, init.headers.Authorization])).toEqual([
      ['http://localhost:8123/api/states/light.a', 'Bearer old-token'],
      ['http://ha:8123/api/states/light.a', 'Bearer new-token'],
    ]);
    // The stored one is now the one being refused: once is enough.
    expect(await shared.queryState('light.a')).toEqual({ success: false, error: 'HA API error: 401 Unauthorized' });
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });

  it('never swaps a token somebody is trying out for the stored one', async () => {
    mockFetch.mockResolvedValueOnce({ ok: false, status: 401, statusText: 'Unauthorized' });
    expect((await service.testConnection()).success).toBe(false);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('queries entity state', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      headers: { get: () => 'application/json' },
      json: () => Promise.resolve({
        entity_id: 'light.living_room',
        state: 'on',
        attributes: { brightness: 255, friendly_name: 'Living Room' },
        last_changed: '2026-04-14T10:00:00Z',
        last_updated: '2026-04-14T10:00:00Z',
      }),
    });

    const result = await service.queryState('light.living_room');

    expect(result.success).toBe(true);
    expect(result.data).toMatchObject({ entity_id: 'light.living_room', state: 'on' });
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:8123/api/states/light.living_room',
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer test-token' }),
      }),
    );
  });

  it('calls a service', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      headers: { get: () => 'application/json' },
      json: () => Promise.resolve([{ entity_id: 'light.living_room', state: 'off' }]),
    });

    const result = await service.callService('light', 'turn_off', 'light.living_room');

    expect(result.success).toBe(true);
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:8123/api/services/light/turn_off',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ entity_id: 'light.living_room' }),
      }),
    );
  });

  it('fires an event', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      headers: { get: () => 'application/json' },
      json: () => Promise.resolve({ message: 'Event fired.' }),
    });

    const result = await service.fireEvent('custom_event', { key: 'value' });

    expect(result.success).toBe(true);
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:8123/api/events/custom_event',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ key: 'value' }),
      }),
    );
  });

  it('gets history', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      headers: { get: () => 'application/json' },
      json: () => Promise.resolve([[{ state: '20.5', last_changed: '2026-04-14T09:00:00Z' }]]),
    });

    const result = await service.getHistory('sensor.temperature', '2026-04-14T00:00:00Z', '2026-04-14T12:00:00Z');

    expect(result.success).toBe(true);
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/history/period/2026-04-14T00%3A00%3A00Z'),
      expect.any(Object),
    );
  });

  it('renders a template', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: true,
      headers: { get: () => 'text/plain' },
      text: () => Promise.resolve('Living Room is on'),
    });

    const result = await service.renderTemplate('{{ states("light.living_room") }}');

    expect(result.success).toBe(true);
    expect(result.data).toEqual({ result: 'Living Room is on' });
  });

  it('handles API errors gracefully', async () => {
    mockFetch.mockResolvedValueOnce({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
    });

    const result = await service.queryState('light.nonexistent');

    expect(result.success).toBe(false);
    expect(result.error).toContain('401');
  });

  it('handles network failures gracefully', async () => {
    mockFetch.mockRejectedValueOnce(new Error('Connection refused'));

    const result = await service.queryState('light.test');

    expect(result.success).toBe(false);
    expect(result.error).toContain('Connection refused');
  });

  it('parses entity registry from states response', () => {
    const states: any[] = [
      {
        entity_id: 'light.living_room_ceiling',
        state: 'on',
        attributes: { friendly_name: 'Living Room Ceiling' },
      },
      {
        entity_id: 'sensor.temperature',
        state: '21.5',
        attributes: { friendly_name: 'Temperature', unit_of_measurement: '°C' },
      },
    ];

    const entities = service.parseEntityRegistry(states);

    expect(entities).toHaveLength(2);
    expect(entities[0]).toMatchObject({
      entity_id: 'light.living_room_ceiling',
      domain: 'light',
      friendly_name: 'Living Room Ceiling',
      state: 'on',
    });
    expect(entities[1]).toMatchObject({
      entity_id: 'sensor.temperature',
      domain: 'sensor',
      friendly_name: 'Temperature',
    });
  });
});
