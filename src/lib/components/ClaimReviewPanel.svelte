<script lang="ts">
  interface RankedCandidate {
    url: string;
    title: string;
    domain: string;
    reputable: boolean;
    /** Published in the UK. Shown, not just ranked on — an author choosing
     *  between two sources deserves to see why one is above the other. */
    uk: boolean;
    /** University, research institute or open repository. */
    academic: boolean;
    /** Has an interest in the claim being true. Shown as a warning rather than
     *  hidden: sometimes the subject's own page IS the right citation. */
    affiliated: boolean;
    why: string;
    score: number;
  }

  interface ReviewedClaim {
    claim: string;
    snippet: string;
    searchQuery: string;
    candidates: RankedCandidate[];
    status: 'pending' | 'searching' | 'done' | 'error';
    error?: string;
    resultsCount?: number;
    /** The query as it stands, which the author may have edited. Separate from
     *  `searchQuery` so "search again" can be re-run with different words
     *  without losing what the model originally asked. */
    query?: string;
    /** Every URL already shown for this claim. A second search that returned
     *  the same page one would read as a broken button. */
    seen?: string[];
    researching?: boolean;
    /** The query returned results but none of them were new. */
    exhausted?: boolean;
    inserted?: { url: string; mode: 'inline' | 'reference'; n?: number };
  }

  interface Props {
    getHTML: () => string;
    insertInlineLink: (snippet: string, url: string, title?: string) => boolean;
    /** Adds a marker in the prose and an entry in the post's references block,
     *  which the reading surface renders in the article footer. */
    insertReference: (snippet: string, url: string, title?: string) => number;
  }

  let { getHTML, insertInlineLink, insertReference }: Props = $props();

  type Phase = 'idle' | 'extracting' | 'searching' | 'done' | 'error';

  let phase = $state<Phase>('idle');
  let phaseMsg = $state<string>('');
  let error = $state<string | null>(null);
  let claims = $state<ReviewedClaim[]>([]);
  let lastRunAt = $state<Date | null>(null);
  let mode = $state<'inline' | 'reference'>('reference');
  let abortCtl: AbortController | null = null;

  let progressDone = $derived(claims.filter((c) => c.status === 'done' || c.status === 'error').length);
  let progressTotal = $derived(claims.length);

  function reset() {
    error = null;
    claims = [];
    phase = 'idle';
    phaseMsg = '';
  }

  async function review() {
    reset();
    abortCtl?.abort();
    abortCtl = new AbortController();

    const html = getHTML();
    if (!html.trim()) {
      error = 'Nothing to review yet.';
      phase = 'error';
      return;
    }

    phase = 'extracting';
    phaseMsg = 'Connecting…';

    try {
      const res = await fetch(`/api/admin/blog/review-claims`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ html, format: 'html' }),
        signal: abortCtl.signal,
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        error = body.error ?? `Error ${res.status}`;
        phase = 'error';
        return;
      }
      if (!res.body) {
        error = 'No response stream';
        phase = 'error';
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });

        let nl: number;
        while ((nl = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          try {
            handleEvent(JSON.parse(line));
          } catch (parseErr) {
            console.error('bad event line:', line, parseErr);
          }
        }
      }
      // flush any trailing line
      if (buf.trim()) {
        try { handleEvent(JSON.parse(buf.trim())); } catch { /* ignore */ }
      }
    } catch (e) {
      if ((e as Error).name === 'AbortError') {
        phase = 'idle';
        return;
      }
      error = e instanceof Error ? e.message : 'Network error';
      phase = 'error';
    }
  }

  function cancel() {
    abortCtl?.abort();
    phase = 'idle';
    phaseMsg = '';
  }

  function handleEvent(ev: any) {
    switch (ev.type) {
      case 'phase':
        phase = ev.phase as Phase;
        phaseMsg = ev.message ?? '';
        break;
      case 'claims-found':
        claims = (ev.seeds ?? []).map((s: any) => ({
          claim: s.claim,
          snippet: s.snippet,
          searchQuery: s.searchQuery,
          candidates: [],
          status: 'pending' as const,
        }));
        if (claims.length === 0) phaseMsg = 'No factual claims found in this post.';
        break;
      case 'claim-start': {
        const i = ev.index as number;
        if (claims[i]) claims[i] = { ...claims[i], status: 'searching' };
        break;
      }
      case 'claim-done': {
        const i = ev.index as number;
        if (claims[i]) {
          claims[i] = {
            ...claims[i],
            status: ev.error ? 'error' : 'done',
            candidates: ev.candidates ?? [],
            resultsCount: ev.resultsCount,
            error: ev.error,
            // Seed the editable query from what the model asked, and start the
            // seen-set from this first page — a later "search again" subtracts
            // both, so it cannot hand back what is already on screen.
            query: claims[i].searchQuery,
            seen: (ev.candidates ?? []).map((c: RankedCandidate) => c.url),
          };
        }
        break;
      }
      case 'done':
        phase = 'done';
        phaseMsg = '';
        lastRunAt = new Date();
        if ((ev.claims ?? claims).length === 0) phaseMsg = 'No factual claims found.';
        break;
      case 'error':
        error = ev.error ?? 'Unknown error';
        phase = 'error';
        break;
    }
  }

  /**
   * Search again for ONE claim, on the author's terms.
   *
   * Hits `/search-sources`, not `/review-claims`: re-running the streamed pass
   * would spend a model call re-extracting every claim in the post and hand
   * back the same four sources for this one. This sends the (possibly edited)
   * query and everything already shown, so what comes back is genuinely new.
   */
  async function searchAgain(claimIdx: number) {
    const c = claims[claimIdx];
    if (!c || c.researching) return;
    const query = (c.query ?? c.searchQuery).trim();
    if (!query) return;

    claims[claimIdx] = { ...c, researching: true, exhausted: false };
    error = null;
    try {
      const res = await fetch(`/api/admin/blog/search-sources`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, claim: c.claim, exclude: c.seen ?? c.candidates.map((x) => x.url) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? `Search failed (${res.status})`);

      const fresh: RankedCandidate[] = data.candidates ?? [];
      const cur = claims[claimIdx];
      claims[claimIdx] = {
        ...cur,
        researching: false,
        query,
        // Replace rather than append: the author said none of these were right.
        candidates: fresh,
        resultsCount: data.resultsCount ?? 0,
        exhausted: !!data.exhausted,
        // Accumulated across every search for this claim, so a third look does
        // not return what the second one already rejected.
        seen: [...(cur.seen ?? cur.candidates.map((x) => x.url)), ...fresh.map((f) => f.url)],
      };
    } catch (e) {
      claims[claimIdx] = { ...claims[claimIdx], researching: false };
      error = e instanceof Error ? e.message : 'Source search failed';
    }
  }

  function insert(claimIdx: number, candidate: RankedCandidate) {
    const c = claims[claimIdx];
    if (!c) return;
    if (mode === 'inline') {
      const ok = insertInlineLink(c.snippet, candidate.url, candidate.title);
      if (!ok) {
        error = `Couldn't locate snippet in editor: "${c.snippet.slice(0, 60)}…"`;
        return;
      }
      claims[claimIdx] = { ...c, inserted: { url: candidate.url, mode: 'inline' } };
    } else {
      const n = insertReference(c.snippet, candidate.url, candidate.title);
      claims[claimIdx] = { ...c, inserted: { url: candidate.url, mode: 'reference', n } };
    }
  }

  let isRunning = $derived(phase === 'extracting' || phase === 'searching');
</script>

<section class="nm-sec claim-panel">
  <div class="nm-sec-hd claim-hd">
    <span class="sr-label-tight">Fact-check &amp; Sources</span>
    <span class="claim-actions">
      <label class="mode-pick">
        Insert as
        <select bind:value={mode} class="nm-text-input mode-select" disabled={isRunning}>
          <option value="reference">Source in footer</option>
          <option value="inline">Inline link</option>
        </select>
      </label>
      {#if isRunning}
        <button class="nm-link-btn danger" onclick={cancel}>Cancel</button>
      {/if}
      <button class="nm-save-btn" onclick={review} disabled={isRunning}>
        {isRunning ? 'Reviewing…' : 'Review claims'}
      </button>
    </span>
  </div>

  {#if isRunning}
    <div class="progress">
      <div class="progress-line">
        <span class="spinner" aria-hidden="true"></span>
        <span class="progress-text">
          {#if phase === 'extracting'}
            {phaseMsg || 'Extracting claims…'}
          {:else if phase === 'searching'}
            Searching sources via Tavily — {progressDone}/{progressTotal} done
          {/if}
        </span>
      </div>
      {#if progressTotal > 0}
        <div class="bar"><div class="bar-fill" style:width={`${(progressDone / progressTotal) * 100}%`}></div></div>
      {/if}
    </div>
  {/if}

  {#if error}
    <div class="banner banner-error">{error}</div>
  {/if}

  {#if !isRunning && claims.length === 0 && !error}
    <p class="muted">
      Click <strong>Review claims</strong> to extract factual statements and find sources.
      UK academics rank first, then other academics, then UK institutions and press; a source
      with an interest in the claim is pushed down and labelled. If none of them is right, edit
      the search terms and look again. Citing one adds a small marker in the prose and the
      source itself to the post&rsquo;s footer, not to the body.
    </p>
  {/if}

  {#if claims.length > 0}
    {#if lastRunAt && phase === 'done'}
      <p class="muted small">Reviewed {lastRunAt.toLocaleTimeString()} · {claims.length} claim{claims.length === 1 ? '' : 's'}</p>
    {/if}
    <ol class="claims">
      {#each claims as c, i}
        <li class="claim claim-{c.status}" class:has-insert={!!c.inserted}>
          <div class="claim-head">
            <div class="claim-num">{i + 1}</div>
            <div class="claim-body">
              <div class="claim-text">{c.claim}</div>
              <div class="claim-meta">
                {#if c.status === 'pending'}
                  <span class="status-dot pending"></span> Queued
                {:else if c.status === 'searching'}
                  <span class="spinner small" aria-hidden="true"></span> Searching: <code>{c.searchQuery}</code>
                {:else if c.status === 'done'}
                  <span class="status-dot done"></span>
                  {c.candidates.length} source{c.candidates.length === 1 ? '' : 's'}{c.resultsCount ? ` (from ${c.resultsCount} results)` : ''} · query: <code>{c.searchQuery}</code>
                {:else}
                  <span class="status-dot error"></span> {c.error ?? 'lookup failed'}
                {/if}
              </div>
              <div class="claim-snippet">&ldquo;{c.snippet}&rdquo;</div>
            </div>
          </div>

          {#if c.status === 'done' || c.researching}
            <!-- The query is editable because "none of these are right" is
                 usually a wording problem, not a search problem. -->
            <div class="requery">
              <input
                class="nm-text-input requery-input"
                value={c.query ?? c.searchQuery}
                placeholder="Search terms"
                disabled={c.researching}
                onchange={(e) => { claims[i] = { ...claims[i], query: e.currentTarget.value }; }}
                onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); searchAgain(i); } }}
              />
              <button class="nm-btn-ghost" onclick={() => searchAgain(i)} disabled={c.researching}>
                {c.researching ? 'Searching…' : 'Search again'}
              </button>
            </div>
            {#if c.exhausted}
              <div class="claim-note">
                Nothing new for those terms — everything it found has already been shown.
                Change the wording and search again.
              </div>
            {/if}
          {/if}

          {#if c.status === 'done' && c.candidates.length === 0 && !c.researching && !c.exhausted}
            <div class="claim-error">No sources found. Try rewording the search terms above.</div>
          {:else if c.candidates.length > 0}
            <ul class="candidates">
              {#each c.candidates as cand}
                <li class="cand" class:reputable={cand.reputable} class:uk={cand.uk} class:affiliated={cand.affiliated}>
                  <a href={cand.url} target="_blank" rel="noopener noreferrer" class="cand-url">
                    <span class="cand-title">{cand.title}</span>
                    <span class="cand-domain">
                      {cand.domain}{cand.reputable ? ' · reputable' : ''}
                      {#if cand.academic}<span class="cand-tag cand-academic">ACADEMIC</span>{/if}
                      {#if cand.uk}<span class="cand-tag cand-uk">UK</span>{/if}
                      {#if cand.affiliated}<span class="cand-tag cand-affiliated">AFFILIATED</span>{/if}
                    </span>
                  </a>
                  {#if cand.why}<div class="cand-why">{cand.why}</div>{/if}
                  <button
                    class="nm-btn-ghost cand-insert"
                    onclick={() => insert(i, cand)}
                    disabled={!!c.inserted}
                  >
                    {c.inserted?.url === cand.url ? 'Cited' : mode === 'reference' ? 'Cite in footer' : 'Link inline'}
                  </button>
                </li>
              {/each}
            </ul>
          {/if}
        </li>
      {/each}
    </ol>
  {/if}
</section>

<style>
  .claim-panel { display: flex; flex-direction: column; gap: 0.6rem; }
  .claim-hd { flex-wrap: wrap; gap: 0.5rem; }
  .claim-actions { margin-left: auto; display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; }
  .cand-tag {
    display: inline-block;
    margin-left: 0.4rem;
    padding: 0 0.3rem;
    border: 1px solid currentcolor;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: 0.08em;
  }

  .cand-uk { color: var(--accent-ink); }
  .cand-academic { color: var(--accent-text); }
  /* A warning, not a rejection — the subject's own page is sometimes the right
     citation, so it stays selectable and just says what it is. */
  .cand-affiliated { color: var(--warn); }
  .cand.affiliated { opacity: 0.85; }

  .requery {
    display: flex;
    gap: 0.4rem;
    align-items: center;
    margin: 0.5rem 0 0.4rem;
  }

  .requery-input {
    flex: 1;
    min-width: 0;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
  }

  .claim-note {
    margin: 0.3rem 0 0.5rem;
    font-size: var(--fs-label);
    color: var(--text-muted);
  }
  .mode-pick {
    display: inline-flex; align-items: center; gap: 0.4rem;
    font-family: var(--font-mono); font-size: var(--fs-label-xs);
    text-transform: uppercase; letter-spacing: 0.1em;
    color: var(--text-secondary);
  }
  .mode-select { width: auto; padding: 4px 8px; }
  .muted { color: var(--text-secondary); margin: 0; }
  .small { font-size: 0.85rem; color: var(--text-ghost); }

  .progress {
    padding: 0.6rem 0.8rem;
    border: 1px solid var(--accent);
    background: var(--accent-tint-04);
    border-radius: 0;
    display: flex; flex-direction: column; gap: 0.5rem;
  }
  .progress-line { display: flex; align-items: center; gap: 0.5rem; }
  .progress-text { color: var(--text-primary); font-size: 0.9rem; }
  .bar { height: 4px; background: var(--card-border); border-radius: 0; overflow: hidden; }
  .bar-fill { height: 100%; background: var(--accent); transition: width 0.25s ease-out; }

  .spinner {
    display: inline-block;
    width: 14px; height: 14px;
    border: 2px solid var(--line-strong);
    border-top-color: var(--accent);
    border-radius: 50%;
    animation: spin 0.8s linear infinite;
    flex-shrink: 0;
  }
  .spinner.small { width: 10px; height: 10px; border-width: 1.5px; }
  @keyframes spin { to { transform: rotate(360deg); } }

  .status-dot {
    display: inline-block; width: 8px; height: 8px; border-radius: 50%;
    flex-shrink: 0; margin-right: 2px; vertical-align: middle;
  }
  .status-dot.pending { background: var(--text-ghost); }
  .status-dot.done { background: var(--success); }
  .status-dot.error { background: var(--error); }

  .claims { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 0.9rem; }
  .claim {
    border: 1px solid var(--line-strong);
    border-radius: 0;
    padding: 0.75rem 0.9rem;
    background: var(--card-bg);
    display: flex; flex-direction: column; gap: 0.55rem;
  }
  .claim-pending { opacity: 0.7; }
  .claim-searching { border-color: var(--accent); }
  .claim-error { color: var(--error); font-size: 0.85rem; }
  .claim.has-insert { border-color: var(--success); background: var(--success-bg); }

  .claim-head { display: flex; gap: 0.6rem; align-items: flex-start; }
  .claim-num {
    flex-shrink: 0;
    width: 24px; height: 24px;
    display: flex; align-items: center; justify-content: center;
    border-radius: 50%;
    background: var(--accent); color: var(--bg);
    font-family: var(--font-mono); font-size: var(--fs-label-xs); font-weight: 700;
  }
  .claim-body { flex: 1; min-width: 0; }
  .claim-text { font-weight: 600; color: var(--text-primary); margin-bottom: 0.3rem; }
  .claim-meta {
    display: flex; align-items: center; gap: 0.4rem; flex-wrap: wrap;
    font-family: var(--font-mono); font-size: var(--fs-label-xs); text-transform: uppercase; letter-spacing: 0.08em;
    color: var(--text-secondary); margin-bottom: 0.35rem;
  }
  .claim-meta code {
    font-family: var(--font-code); font-size: var(--fs-label-xs);
    padding: 1px 5px; background: var(--card-border); border-radius: 0; text-transform: none;
  }
  .claim-snippet { font-style: italic; color: var(--text-ghost); font-size: 0.88rem; }

  .candidates { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 0.45rem; }
  .cand {
    border: 1px solid var(--line-strong);
    border-radius: 0;
    padding: 0.55rem 0.75rem;
    display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem 0.7rem;
  }
  .cand.reputable { border-color: var(--accent); background: var(--accent-tint-04); }
  .cand-url { display: flex; flex-direction: column; flex: 1 1 60%; text-decoration: none; }
  .cand-title { color: var(--text-primary); font-weight: 600; font-size: 0.95rem; }
  .cand-domain { color: var(--text-ghost); font-family: var(--font-mono); font-size: var(--fs-label-xs); text-transform: uppercase; letter-spacing: 0.1em; }
  .cand-why { width: 100%; color: var(--text-secondary); font-size: 0.85rem; }
  .cand-insert { margin-left: auto; }

  .banner {
    padding: 0.5rem 0.75rem;
    border: 1px solid var(--line-strong);
    border-radius: 0;
    font-size: 0.9rem;
  }
  .banner-error { color: var(--error); border-color: var(--error-border); background: var(--error-bg); }
</style>
