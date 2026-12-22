<script lang="ts">
  // Asking for a feature: one box, the four choices that shape a build, one
  // button. The choices show their current values rather than hiding behind a
  // fold, because where a build may stop is a permission.
  import { goto } from '$app/navigation';
  import { AUTOPILOT_ROUNDS, PRODUCT_AREAS, RELEASE_POLICIES, type ReleasePolicy } from '$lib/jkai/development';
  import { RELEASE_POLICY_LABELS } from '$lib/constants/development';
  import DevelopmentModelSelect from './DevelopmentModelSelect.svelte';

  let outcome = $state('');
  let area = $state('Platform');
  let modelId = $state('');
  let releasePolicy = $state<ReleasePolicy>('preview_only');
  let autopilot = $state(false);
  let maxRounds = $state<number>(AUTOPILOT_ROUNDS.default);
  let busy = $state(false);
  let error = $state('');

  async function create() {
    if (busy || !outcome.trim()) return;
    busy = true;
    error = '';
    try {
      const response = await fetch('/api/jkai/development', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ outcome, area, modelId, releasePolicy, autopilot, maxRounds }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? 'Your idea was not saved. It is still in the box; try again.');
      await goto(`/jkai/develop/${result.buildId}?refine=1`);
    } catch (e) {
      error = e instanceof Error ? e.message : 'Your idea was not saved. It is still in the box; try again.';
    } finally {
      busy = false;
    }
  }

  /** Ctrl or Cmd+Enter sends, as it does in chat. */
  function onkeydown(e: KeyboardEvent) {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      void create();
    }
  }
</script>

<form onsubmit={(e) => { e.preventDefault(); void create(); }}>
  <h2><label for="develop-ask">What should we build?</label></h2>
  <textarea
    id="develop-ask"
    class="text-input area"
    required
    disabled={busy}
    rows="3"
    maxlength="20000"
    bind:value={outcome}
    {onkeydown}
    aria-describedby="develop-hint"
    placeholder="For example: compare two weeks of health data and save the comparison."
  ></textarea>

  <div class="options sr-grid" data-kind="cols">
    <label>
      <span class="field-label">Product area</span>
      <select class="text-input" aria-label="Product area" bind:value={area} disabled={busy}>
        {#each PRODUCT_AREAS as value (value)}<option>{value}</option>{/each}
      </select>
    </label>
    <DevelopmentModelSelect bind:value={modelId} disabled={busy} />
    <label>
      <span class="field-label">Where it stops</span>
      <select class="text-input" aria-label="Where it stops" bind:value={releasePolicy} disabled={busy}>
        {#each RELEASE_POLICIES as value (value)}<option {value}>{RELEASE_POLICY_LABELS[value]}</option>{/each}
      </select>
    </label>
    <div>
      <span class="field-label" id="develop-pilot">On its own</span>
      <div class="pilot">
        <label class="check"><input type="checkbox" bind:checked={autopilot} disabled={busy} /> Autopilot</label>
        {#if autopilot}
          <label class="rounds"><input class="text-input" type="number" min="1" max={AUTOPILOT_ROUNDS.max} bind:value={maxRounds} disabled={busy} aria-label="Round limit" /> rounds</label>
        {/if}
      </div>
    </div>
  </div>

  {#if autopilot}
    <p class="note">
      A second model checks each result against the brief, sends the gaps back, and answers the
      builder's questions from the brief you accepted. It stops and asks you when the brief does not
      settle something, when it runs out of rounds, or when something fails. Anything touching
      sign-in, secrets or releases always waits for you.
    </p>
  {/if}

  <div class="send">
    <button class="cta" disabled={busy || !outcome.trim()}>{busy ? 'Saving your idea…' : 'Draft the brief'}</button>
    <p id="develop-hint">jkai turns this into a brief. Nothing is built until you accept it.</p>
  </div>
  {#if error}<p role="alert" class="err">{error}</p>{/if}
</form>

<style>
  form {
    display: grid;
    gap: 16px;
  }
  h2 {
    margin: 0;
    font-family: var(--font-display);
    font-weight: var(--font-display-weight);
    font-size: var(--fs-display-xs);
    line-height: 1.2;
    letter-spacing: var(--tracking-display);
  }
  .text-input {
    width: 100%;
    box-sizing: border-box;
  }
  select.text-input,
  input.text-input {
    min-height: 44px;
  }
  .text-input:focus-visible,
  .check input:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .options {
    --cols: 4;
    --cols-phone: 2;
    gap: 14px 18px;
    align-items: start;
  }
  .options > :global(*) {
    min-width: 0;
  }
  .field-label {
    margin-bottom: 8px;
  }
  .pilot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0 16px;
    min-height: 44px;
    font-size: var(--fs-body);
  }
  .check,
  .rounds {
    display: inline-flex;
    align-items: center;
    gap: 9px;
    min-height: 44px;
  }
  .check {
    cursor: pointer;
  }
  .check input {
    width: 18px;
    height: 18px;
    margin: 0;
    accent-color: var(--accent-ink);
  }
  .rounds .text-input {
    width: 64px;
  }
  .note,
  .err {
    margin: 0;
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
  }
  .err {
    color: var(--error);
  }
  .send {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px 18px;
  }
  .send .cta {
    min-height: 44px;
    padding-inline: 22px;
  }
  .send p {
    margin: 0;
    font-size: var(--fs-body-sm);
    color: var(--text-secondary);
  }
  @media (max-width: 760px) {
    .send .cta {
      width: 100%;
      justify-content: center;
    }
  }
</style>
