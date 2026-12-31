import http from 'node:http';

/**
 * Calling an extracted application on this machine's behalf.
 *
 * A browser arrives at an extracted app with Main's session cookie; Main does
 * not have one. When Main needs something from Health or Drive it is acting as
 * itself, and their gateway deliberately refuses a client-supplied identity —
 * right for the internet, wrong for the process next to it. So each app can
 * declare a service lane: a bearer token, and on a match the gateway signs an
 * identity for a configured principal and applies its ordinary owner check.
 *
 * Two things about this are not obvious and both cost time to find:
 *
 * 1. **It cannot use fetch.** The gateway answers only for its canonical Host
 *    and 400s anything else, so a loopback call has to set that header — and
 *    undici silently DROPS a `Host` header, sending the socket's instead.
 *    Measured: a fetch with `Host: strangeramblings.com` to 127.0.0.1 arrives as
 *    `host: 127.0.0.1:<port>`. node:http sends what it is given.
 *
 * 2. **It is loopback, not the public URL.** The gateways bind 127.0.0.1, so
 *    this never leaves the machine — no Cloudflare round trip, and no dependency
 *    on the edge being up for one process to ask another a question.
 *
 * The token authenticates; it does not widen what the app will serve. A lane
 * with no token configured is closed, and this throws rather than falling back
 * to an unauthenticated call that would only 401 anyway.
 */
const CANONICAL_HOST = 'strangeramblings.com';

const APPS = {
	health: { port: 5320, tokenEnv: 'HEALTH_SERVICE_TOKEN' },
	// Not a gateway service lane: SR-Jkai-Core's gateway PASSES THROUGH the
	// paths Main calls (`/api/jkai/intel/chat-context`, `/api/jkai/service/think`:
	// `passthroughPatterns` in Core's deploy/app.json) and each route itself checks the JKAI invoke
	// token — the same credential Core presents when it runs Main's tools, so
	// Main already holds it. See $lib/intel-client/chat-context.
	'jkai-core': { port: 5330, tokenEnv: 'JKAI_INVOKE_TOKEN' },
	// SR-Drive's gateway service lane: signs the owner, whom Drive's app-lane
	// routes (/api/files/app/*) then narrow to the person on the phone. The
	// SR app's Drive goes this way because Drive owns the bytes — see
	// $lib/drive/native-drive.
	drive: { port: 5300, tokenEnv: 'DRIVE_SERVICE_TOKEN' },
	// Casebook's gateway service lane (VPS 127.0.0.1:5450, the app itself on
	// porkserv): signs the owner, whose own check in Casebook then applies. The
	// SR app's keynote mode goes this way — see $lib/server/native-keynote.
	casebook: { port: 5450, tokenEnv: 'CASEBOOK_SERVICE_TOKEN' },
	// Linework's gateway service lane signs a principal of its own, not the owner:
	// it reaches /projects/linework/api/v1 and no page. Research asks it for
	// drawings, see $lib/research/make/linework.server.
	linework: { port: 5520, tokenEnv: 'LINEWORK_SERVICE_TOKEN' },
	// SR-Spend's gateway service lane signs a principal of its own, not the owner:
	// it may POST a question to /projects/spend/api/ask and reach nothing else.
	// Chat's spend_ledger and daydream's spend are answered through it — see
	// $lib/owner-data/spend.server.
	spend: { port: 5470, tokenEnv: 'SPEND_SERVICE_TOKEN' },
} as const satisfies Record<string, { port: number; tokenEnv: string }>;

export type ExtractedApp = keyof typeof APPS;

export class ExtractedAppError extends Error {
	/** The app's own `error` text, when it sent one. Not in `message`, which callers log and match. */
	detail?: string;
}

function refusal(where: string, status: number | undefined, text: string): ExtractedAppError {
	const error = new ExtractedAppError(`${where} returned ${status}`);
	try {
		const said = (JSON.parse(text) as { error?: unknown } | null)?.error;
		if (typeof said === 'string' && said) error.detail = said.slice(0, 300);
	} catch {
		/* not JSON: the status is all there is */
	}
	return error;
}

async function call<T>(
	app: ExtractedApp,
	method: 'GET' | 'POST' | 'DELETE',
	path: string,
	payload: unknown,
	{ timeoutMs = 4000, port = APPS[app].port }: { timeoutMs?: number; port?: number },
): Promise<T> {
	const token = process.env[APPS[app].tokenEnv];
	if (!token) {
		throw new ExtractedAppError(
			`${APPS[app].tokenEnv} is not set, so the ${app} service lane is closed`,
		);
	}
	const encoded = payload === undefined ? undefined : Buffer.from(JSON.stringify(payload));

	const body = await new Promise<string>((resolve, reject) => {
		const request = http.request(
			{
				host: '127.0.0.1',
				port,
				path,
				method,
				// Host is set explicitly, and it is the reason node:http is used at
				// all — see the note at the top of this file.
				headers: {
					Host: CANONICAL_HOST,
					Authorization: `Bearer ${token}`,
					...(encoded
						? { 'content-type': 'application/json', 'content-length': encoded.length }
						: {}),
				},
				timeout: timeoutMs,
			},
			(response) => {
				let text = '';
				response.setEncoding('utf8');
				response.on('data', (chunk) => (text += chunk));
				response.on('end', () => {
					// 2xx, not 200: a save answers 201 Created.
					const status = response.statusCode ?? 0;
					if (status >= 200 && status < 300) resolve(text);
					else reject(refusal(`${app}${path}`, response.statusCode, text));
				});
			},
		);
		// `timeout` above is a socket IDLE timeout: a response that trickles in
		// never trips it. This caps the whole call, so a caller's budget holds.
		const deadline = setTimeout(() => {
			request.destroy(new ExtractedAppError(`${app}${path} exceeded ${timeoutMs}ms`));
		}, timeoutMs);
		deadline.unref?.();
		request.on('close', () => clearTimeout(deadline));
		request.on('timeout', () => {
			// destroy() does not itself reject; the 'error' handler below does.
			request.destroy(new ExtractedAppError(`${app}${path} timed out after ${timeoutMs}ms`));
		});
		request.on('error', (error) =>
			reject(error instanceof ExtractedAppError ? error : new ExtractedAppError(String(error))),
		);
		if (encoded) request.write(encoded);
		request.end();
	});

	try {
		return JSON.parse(body) as T;
	} catch {
		throw new ExtractedAppError(`${app}${path} did not return JSON`);
	}
}

export function getFromExtracted<T>(
	app: ExtractedApp,
	path: string,
	options: { timeoutMs?: number; port?: number } = {},
): Promise<T> {
	return call<T>(app, 'GET', path, undefined, options);
}

export function postToExtracted<T>(
	app: ExtractedApp,
	path: string,
	payload: unknown,
	options: { timeoutMs?: number; port?: number } = {},
): Promise<T> {
	return call<T>(app, 'POST', path, payload, options);
}

export function deleteFromExtracted<T>(
	app: ExtractedApp,
	path: string,
	options: { timeoutMs?: number; port?: number } = {},
): Promise<T> {
	return call<T>(app, 'DELETE', path, undefined, options);
}

export interface RawExtractedResponse {
	status: number;
	headers: http.IncomingHttpHeaders;
	body: Buffer;
}

/**
 * One request, answered as it came — any status, the headers and the raw
 * bytes. For callers that relay a refusal's own words or stream a file, which
 * the JSON helpers above cannot (they throw on any non-2xx).
 */
export function requestExtracted(
	app: ExtractedApp,
	method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
	path: string,
	{
		headers = {},
		body,
		timeoutMs = 10_000,
		maxBytes = 64 * 1024 * 1024,
	}: { headers?: Record<string, string>; body?: Buffer; timeoutMs?: number; maxBytes?: number } = {},
): Promise<RawExtractedResponse> {
	const token = process.env[APPS[app].tokenEnv];
	if (!token) {
		return Promise.reject(
			new ExtractedAppError(`${APPS[app].tokenEnv} is not set, so the ${app} service lane is closed`),
		);
	}
	return new Promise<RawExtractedResponse>((resolve, reject) => {
		const request = http.request(
			{
				host: '127.0.0.1',
				port: APPS[app].port,
				path,
				method,
				headers: {
					...headers,
					Host: CANONICAL_HOST,
					Authorization: `Bearer ${token}`,
					...(body ? { 'content-length': body.length } : {}),
				},
				timeout: timeoutMs,
			},
			(response) => {
				const chunks: Buffer[] = [];
				let size = 0;
				response.on('data', (chunk: Buffer) => {
					size += chunk.length;
					if (size > maxBytes) {
						request.destroy(new ExtractedAppError(`${app}${path} answered more than ${maxBytes} bytes`));
						return;
					}
					chunks.push(chunk);
				});
				response.on('end', () =>
					resolve({ status: response.statusCode ?? 0, headers: response.headers, body: Buffer.concat(chunks) }),
				);
			},
		);
		const deadline = setTimeout(() => {
			request.destroy(new ExtractedAppError(`${app}${path} exceeded ${timeoutMs}ms`));
		}, timeoutMs);
		deadline.unref?.();
		request.on('close', () => clearTimeout(deadline));
		request.on('timeout', () => request.destroy(new ExtractedAppError(`${app}${path} timed out after ${timeoutMs}ms`)));
		request.on('error', (error) =>
			reject(error instanceof ExtractedAppError ? error : new ExtractedAppError(String(error))),
		);
		if (body) request.write(body);
		request.end();
	});
}

export interface StreamedExtractedResponse {
	status: number;
	headers: http.IncomingHttpHeaders;
	/** The body as it arrives; destroying it (or cancelling the web stream made from it) closes the socket. */
	body: http.IncomingMessage;
}

/**
 * One request whose answer is handed over as soon as its headers arrive, the
 * body still streaming — for relaying bytes (the SR app's Drive previews)
 * without holding them in Main's memory first. `timeoutMs` caps the wait for
 * the headers and then the whole body; the socket's idle timeout is the same.
 */
export function streamExtracted(
	app: ExtractedApp,
	method: 'GET',
	path: string,
	{ headers = {}, timeoutMs = 10_000 }: { headers?: Record<string, string>; timeoutMs?: number } = {},
): Promise<StreamedExtractedResponse> {
	const token = process.env[APPS[app].tokenEnv];
	if (!token) {
		return Promise.reject(
			new ExtractedAppError(`${APPS[app].tokenEnv} is not set, so the ${app} service lane is closed`),
		);
	}
	return new Promise<StreamedExtractedResponse>((resolve, reject) => {
		const request = http.request(
			{
				host: '127.0.0.1',
				port: APPS[app].port,
				path,
				method,
				headers: { ...headers, Host: CANONICAL_HOST, Authorization: `Bearer ${token}` },
				timeout: timeoutMs,
			},
			(response) => resolve({ status: response.statusCode ?? 0, headers: response.headers, body: response }),
		);
		const deadline = setTimeout(() => {
			request.destroy(new ExtractedAppError(`${app}${path} exceeded ${timeoutMs}ms`));
		}, timeoutMs);
		deadline.unref?.();
		request.on('close', () => clearTimeout(deadline));
		request.on('timeout', () => request.destroy(new ExtractedAppError(`${app}${path} timed out after ${timeoutMs}ms`)));
		// Before the headers this rejects; after them it is a no-op here and the
		// body stream errors instead, which ends the relayed response.
		request.on('error', (error) =>
			reject(error instanceof ExtractedAppError ? error : new ExtractedAppError(String(error))),
		);
		request.end();
	});
}
