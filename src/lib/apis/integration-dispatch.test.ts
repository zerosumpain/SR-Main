import { beforeEach, describe, expect, it, vi } from 'vitest';
const { call, row, update } = vi.hoisted(() => ({
  call: vi.fn(), update: vi.fn(async () => ({ id: 'row' })),
  row: { name: 'Fixture operation', api: 'fixture', method: 'GET', path: '/records/{station}', params: [{ name: 'station', in: 'path', required: true, type: 'string' }], outputs: [{ name: 'records', expr: 'json.records', type: 'array' }] },
}));
vi.mock('$lib/datastore', () => ({ DatastoreError: class extends Error {}, ensureCollection: vi.fn(), getRecordByKey: vi.fn(async () => ({ key: 'fixture', data: row })), queryRecords: vi.fn(async () => ({ records: [] })), updateRecord: update, upsertRecord: vi.fn(), deleteRecord: vi.fn() }));
vi.mock('$lib/tools/tools/apis', () => ({ callCatalogApi: call, slugifyName: (s: string) => s.toLowerCase() }));
import { callIntegration } from './integrations';
import { handleIntegrationCall, handleIntegrationSend, handleIntegrationTest } from '$lib/tools/tools/api-integrations';
beforeEach(() => { call.mockReset(); update.mockClear(); row.method = 'GET'; });
describe('saved integration dispatch boundary', () => {
  it('rejects unknown parameters without contacting the provider and supplies the repair schema', async () => {
    const result = await handleIntegrationCall({ key: 'fixture', params: { station: 'DAR', typo: true } });
    expect(result).toMatchObject({ success: false, data: { outcome: 'invalid_parameters', inputSchema: { required: ['station'], additionalProperties: false } } });
    expect(call).not.toHaveBeenCalled();
  });
  it('passes validated parameters to exactly the saved endpoint', async () => {
    call.mockResolvedValue({ success: true, data: { status: 200, json: { records: [] } } });
    const result = await callIntegration({ key: 'fixture', params: { station: 'DAR' } });
    expect(call).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ api: 'fixture', path: '/records/DAR', method: 'GET' }));
    expect(result.response).toMatchObject({ outcome: 'empty', scope: { station: 'DAR' } });
  });
  it('holds a saved look-up to a look-up, and tells it whether John is there', async () => {
    call.mockResolvedValue({ success: true, data: { status: 200, json: { records: [] } } });
    const args = { key: 'fixture', params: { station: 'DAR' } };
    const here = { emit: () => {}, principal: { principalId: 'owner', via: 'device' as const, attended: true, jobId: 'job-1' } };
    await handleIntegrationCall(args, here);
    await handleIntegrationTest(args, here);
    await handleIntegrationCall(args);
    expect(call.mock.calls.map(([c]) => c.lookup)).toEqual([
      { ownerPresent: true, sendTool: 'api_integration_send' },
      { ownerPresent: true, sendTool: 'api_integration_send' },
      { ownerPresent: false, sendTool: 'api_integration_send' },
    ]);
    // The one he approves is not held to it.
    await handleIntegrationSend(args, here);
    expect(call.mock.calls.at(-1)![0].lookup).toBeUndefined();
  });
  it('runs one that writes only through the tool he approves', async () => {
    row.method = 'POST';
    call.mockResolvedValue({ success: true, data: { status: 200, json: { records: [1] } } });
    const args = { key: 'fixture', params: { station: 'DAR' } };
    for (const quiet of [handleIntegrationCall, handleIntegrationTest]) {
      const refused = await quiet({ ...args, confirmWrite: true });
      expect(refused).toMatchObject({ success: false, error: expect.stringContaining('api_integration_send') });
    }
    expect(call).not.toHaveBeenCalled();
    expect(await handleIntegrationSend(args)).toMatchObject({ success: true });
    expect(call).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ method: 'POST' }));
  });
  it('does not call an integration broken because we declined to ask', async () => {
    call.mockResolvedValue({ success: false, error: "That service needs one of John's keys, and he is not in this conversation.", data: { declined: true } });
    expect(await handleIntegrationCall({ key: 'fixture', params: { station: 'DAR' } })).toEqual({
      success: false, error: expect.stringContaining('not in this conversation'), data: { integration: 'fixture', outcome: 'declined' },
    });
    expect(update).not.toHaveBeenCalled();
    // A service that really is down still is.
    call.mockResolvedValue({ success: false, error: 'HTTP 503', data: { status: 503 } });
    await handleIntegrationCall({ key: 'fixture', params: { station: 'DAR' } });
    expect(update).toHaveBeenCalledOnce();
  });
  it('does not verify incomplete HTTP-success responses', async () => {
    call.mockResolvedValue({ success: true, data: { status: 200, json: { available: true } } });
    const result = await callIntegration({ key: 'fixture', params: { station: 'DAR' } });
    expect(result).toMatchObject({ success: true, values: { records: null }, response: { outcome: 'incomplete', missingOutputs: ['records'] } });
    expect(update).not.toHaveBeenCalled();
  });
});
