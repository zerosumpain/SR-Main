import { describe, expect, it } from 'vitest';
import { isOwnerPresent, lookupRefusal, type LookupFacts } from './api-lookup-policy';

const forecast: LookupFacts = { url: 'https://api.open-meteo.com/v1/forecast?latitude=52&longitude=-1', carriesKey: false, ownerPresent: false };
const refuse = (over: Partial<LookupFacts>) => lookupRefusal({ ...forecast, ...over }, 'api_send');

describe('a plain look-up', () => {
	it('needs nobody: a GET, however the model dresses it', () => {
		const plain: Array<Partial<LookupFacts>> = [
			{},
			{ method: 'get' },
			{ method: 'HEAD' },
			{ method: '' },
			{ body: null },
			{ body: {} },
			{ body: '' },
			{ headers: {} },
			{ headers: { Accept: 'application/json', 'Accept-Language': 'en-GB', 'User-Agent': 'jkai', 'Content-Type': 'application/json' } },
		];
		for (const over of plain) {
			expect(refuse(over), JSON.stringify(over)).toBeNull();
		}
	});

	it('is nothing that writes, and says which tool does', () => {
		for (const method of ['POST', 'put', 'PATCH', 'DELETE', 'PURGE']) expect(refuse({ method }), method).toMatch(/Use api_send, which John approves/);
	});

	it('is nothing dressed up as one', () => {
		expect(refuse({ body: { to: 'x' } })).toMatch(/nothing in the body/);
		expect(refuse({ headers: { 'X-HTTP-Method-Override': 'DELETE' } })).toMatch(/does not send the header/);
		expect(refuse({ headers: { Authorization: 'Bearer x' } })).toMatch(/does not send the header/);
		expect(refuse({ headers: { Cookie: 'a=b' } })).toMatch(/does not send the header/);
		expect(refuse({ url: 'https://api.example.com/v1/items/1?_method=DELETE' })).toMatch(/something else/);
		expect(refuse({ url: 'https://user:secret@api.example.com/v1' })).toMatch(/cannot carry a sign-in/);
		expect(refuse({ url: 'not a url' })).toMatch(/not a usable address/);
	});

	it('carries one of his keys only while he is there', () => {
		expect(refuse({ carriesKey: true, ownerPresent: true })).toBeNull();
		expect(refuse({ carriesKey: true, ownerPresent: false })).toMatch(/not in this conversation/);
		// Being there does not make a write a look-up.
		expect(refuse({ carriesKey: true, ownerPresent: true, method: 'POST' })).toMatch(/api_send/);
	});
});

describe('who is there', () => {
	const owner = { principalId: 'owner', via: 'session', attended: true, jobId: 'j' } as const;
	it('is the owner, in a browser or on his phone, in a turn that is running', () => {
		expect(isOwnerPresent(owner)).toBe(true);
		expect(isOwnerPresent({ ...owner, via: 'device' })).toBe(true);
	});
	it('is not a background job, WhatsApp, Siri, a member, or a caller who did not say', () => {
		expect(isOwnerPresent(undefined)).toBe(false);
		expect(isOwnerPresent({ ...owner, via: 'whatsapp' })).toBe(false);
		expect(isOwnerPresent({ ...owner, via: 'service' })).toBe(false);
		expect(isOwnerPresent({ ...owner, surface: 'siri', via: 'device' })).toBe(false);
		expect(isOwnerPresent({ ...owner, principalId: 'u_kid' })).toBe(false);
		expect(isOwnerPresent({ ...owner, jobId: undefined })).toBe(false);
	});
});
