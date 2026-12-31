import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';

const lane = vi.hoisted(() => ({ port: 0 }));
vi.mock('$lib/server/extracted-app', async (real) => {
  const actual = await real<typeof import('$lib/server/extracted-app')>();
  return { ...actual, postToExtracted: (app: never, path: string, body: unknown, o: object) => actual.postToExtracted(app, path, body, { ...o, port: lane.port }) };
});
import { drawIt, LineworkError } from './linework.server';

const ask = { ask: 'How a lock works', facts: ['Water lifts the boat.'], labels: ['lock'], shape: 'auto', motion: 'none', care: 'standard' };
let server: http.Server | undefined;
const seen: Array<{ url?: string; host?: string; auth?: string; body: unknown }> = [];

async function linework(status: number, answer: unknown) {
  server = http.createServer(async (req, res) => {
    let text = '';
    for await (const c of req) text += c;
    seen.push({ url: req.url, host: req.headers.host, auth: req.headers.authorization, body: JSON.parse(text) });
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(answer));
  });
  await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
  lane.port = (server.address() as AddressInfo).port;
  vi.stubEnv('LINEWORK_SERVICE_TOKEN', 'k'.repeat(40));
}
afterEach(async () => {
  vi.unstubAllEnvs();
  seen.length = 0;
  await new Promise((r) => (server ? server.close(r) : r(null)));
  server = undefined;
});

describe('asking Linework for a drawing', () => {
  it('goes over the service lane and links to the drawing by our own address', async () => {
    await linework(201, { run: '0a1b-2c', href: 'https://elsewhere.example/x' });
    expect(await drawIt(ask)).toEqual({ run: '0a1b-2c', href: '/projects/linework/runs/0a1b-2c' });
    expect(seen).toEqual([{ url: '/projects/linework/api/v1/draw', host: 'strangeramblings.com', auth: `Bearer ${'k'.repeat(40)}`, body: ask }]);
  });
  it('says why it was refused, and never takes an odd run id into an address', async () => {
    await linework(409, { error: 'Linework has no model to draw with yet.' });
    await expect(drawIt(ask)).rejects.toThrow('Linework would not take it: Linework has no model to draw with yet.');
    await new Promise((r) => server!.close(r));
    await linework(201, { run: '../../admin' });
    await expect(drawIt(ask)).rejects.toBeInstanceOf(LineworkError);
  });
  it('is not a refusal when Linework is down or the lane is not set up', async () => {
    const down = await drawIt(ask).catch((e: unknown) => e);
    expect(down).toBeInstanceOf(Error);
    expect(down).not.toBeInstanceOf(LineworkError);
  });
});
