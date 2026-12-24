#!/usr/bin/env node
// @ts-nocheck: a plain script, run by node as it stands.
/**
 * A stand-in for OpenCode Go, for tests and local previews.
 *
 * It answers in the shapes OpenCode documents, never contacts it, and accepts
 * one key. `POST /__control` changes how it behaves:
 *   { "mode": "ok" | "limit" | "forbidden" | "no-plan" | "balance" | "down",
 *     "percent": [rolling, weekly, monthly] }
 * and `GET /__control` returns the requests it has seen.
 *
 *   node tests/fixtures/fake-opencode.mjs <port> [host]
 */
import { createServer } from 'node:http';

export const FAKE_KEY = 'oc_sk_local_preview_only';

const fail = (type, message) => ({ type: 'error', error: { type, message } });

export function createFakeOpencode() {
  const state = { mode: 'ok', percent: [30, 45, 50], seen: [] };

  const usageReading = () => {
    const spent = state.mode === 'limit';
    const now = Date.now();
    const window = (percent, ms, limited) => ({
      status: limited ? 'rate-limited' : 'ok',
      percent: limited ? 100 : percent,
      resetsAt: new Date(now + ms).toISOString(),
    });
    return {
      usage: {
        rolling: window(state.percent[0], 2.5 * 3_600_000, spent),
        weekly: window(state.percent[1], 4 * 86_400_000, false),
        monthly: window(state.percent[2], 17 * 86_400_000, false),
      },
    };
  };

  const completionUsage = () => ({
    prompt_tokens: 1200,
    completion_tokens: 80,
    total_tokens: 1280,
    cost: state.mode === 'balance' ? 0.00021 : 0,
    opencode: {
      billing_source: state.mode === 'balance' ? 'balance' : 'go',
      list_cost: 0.00021,
      tokens: { input: 200, output: 30, reasoning: 50, cache_read: 1000, cache_write_5m: 0, cache_write_1h: 0 },
    },
  });

  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = raw ? JSON.parse(raw) : null;
    const send = (status, value, headers = {}) => {
      res.writeHead(status, { 'content-type': 'application/json', ...headers });
      res.end(JSON.stringify(value));
    };

    if (req.url === '/__control') {
      if (req.method === 'POST') Object.assign(state, body);
      return send(200, state);
    }
    state.seen.push({ method: req.method, url: req.url, headers: req.headers, body });
    if (req.headers.authorization !== `Bearer ${FAKE_KEY}`) return send(401, fail('AuthError', 'Unauthorized'));
    if (state.mode === 'no-plan') return send(403, fail('EntitlementError', 'OpenCode Go subscription required.'));
    if (req.url === '/v1/usage') return send(200, usageReading());
    if (req.url !== '/openai/v1/chat/completions') return send(404, fail('NotFound', 'Not found'));

    if (!req.headers['x-opencode-session']) return send(400, fail('InvalidRequest', 'A session ID is required.'));
    if (state.mode === 'limit') return send(429, fail('RateLimitError', '5 hour usage limit reached.'), { 'retry-after': '30' });
    if (state.mode === 'forbidden') return send(403, fail('ModelError', 'This model is not available in your regions.'));
    if (state.mode === 'down') return send(503, fail('ProviderError', 'Upstream unavailable.'));

    const head = { id: 'gen_fake', created: 1, model: body.model };
    const text = `The stand-in answered as ${body.model}.`;
    if (!body.stream) {
      return send(200, {
        ...head,
        object: 'chat.completion',
        choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content: text, reasoning_content: 'Thinking.' } }],
        usage: completionUsage(),
      });
    }
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const chunk = (choices, usage) =>
      res.write(`data: ${JSON.stringify({ ...head, object: 'chat.completion.chunk', choices, ...(usage && { usage }) })}\n\n`);
    chunk([{ index: 0, delta: { role: 'assistant', reasoning_content: 'Thinking.' }, finish_reason: null }]);
    for (const word of text.split(/(?<= )/)) chunk([{ index: 0, delta: { content: word }, finish_reason: null }]);
    chunk([{ index: 0, delta: {}, finish_reason: 'stop' }]);
    if (body.stream_options?.include_usage) chunk([], completionUsage());
    res.end('data: [DONE]\n\n');
  });

  return { server, state };
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  const [port = '8790', host = '127.0.0.1'] = process.argv.slice(2);
  createFakeOpencode().server.listen(Number(port), host, () => console.log(`fake OpenCode Go on ${host}:${port}`));
}
