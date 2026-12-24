import { describe, expect, it } from 'vitest';
import { render } from 'svelte/server';
import GmailDetail from './GmailDetail.svelte';
import WhoopDetail from './WhoopDetail.svelte';

const text = (html: string) => html.replace(/<!--.*?-->/gs, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const AUTH = 'https://www.googleapis.com/auth';

describe('what a Status row opens to', () => {
  it('says what a mailbox may read, and what it was not given', () => {
    const account = { id: 3, email: 'me@example.test', scopes: `${AUTH}/gmail.modify ${AUTH}/calendar.readonly`, since: '2026-05-02T10:00:00.000Z' };
    const said = text(render(GmailDetail, { props: { account } }).body);
    expect(said).toContain('Connected 2 May 2026');
    expect(said).toContain('not granted');
    expect(said).toContain('Disconnect me@example.test');
    // The consequence is said when he asks to disconnect, and nothing goes on the first press.
    expect(said).not.toContain('Disconnect and delete');
  });

  it('offers a stop only while a backfill is going', () => {
    const job = { id: 'j', status: 'running', recordsSynced: 12, currentStep: null, startedAt: 1791109298, finishedAt: null, errorMessage: null };
    expect(text(render(WhoopDetail, { props: { job } }).body)).toMatch(/Fetching now: 12 records so far\. Stop/);
    expect(text(render(WhoopDetail, { props: { job: { ...job, status: 'success', finishedAt: 1791109324 } } }).body)).not.toContain('Stop');
    expect(text(render(WhoopDetail, { props: { job: null } }).body)).toContain('Leave both empty');
  });
});
