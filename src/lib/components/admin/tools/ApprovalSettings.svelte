<script lang="ts">
  import { untrack } from 'svelte';
  import { enhance } from '$app/forms';
  import type { ApprovalUiSettings } from '$lib/server/models/settings';

  let {
    settings,
    result,
  }: {
    settings: ApprovalUiSettings;
    /** What the last save came back with. */
    result: { approvalsSaved?: boolean; approvalsError?: string } | null;
  } = $props();
  // His to edit from here; the save does not reset the form.
  let defaultAction = $state(untrack(() => settings.defaultAction));
  let autoSelectSeconds = $state(untrack(() => Math.round(settings.autoSelectMs / 1000)));
  let saving = $state(false);

  const ACTIONS: Record<string, string> = {
    none: 'Wait for me',
    approve: 'Approve it once',
    approve_always: 'Approve it, and every one like it from now on',
    deny: 'Refuse it',
  };
</script>

<form
  class="nm-sec form"
  method="POST"
  action="?tab=approvals&/saveApprovals"
  use:enhance={() => {
    saving = true;
    return async ({ update }) => {
      await update({ reset: false });
      saving = false;
    };
  }}
>
  <div class="nm-sec-hd"><span class="sr-label-tight">When you do not answer</span></div>
  <p class="now">
    {#if defaultAction === 'none'}
      jkai asks before it runs a command its guardrails flag, then waits until you answer.
    {:else}
      jkai asks before it runs a command its guardrails flag. After <strong>{autoSelectSeconds} seconds</strong> with no
      answer the chat screen picks for you: <strong>{ACTIONS[defaultAction]}</strong>.
    {/if}
  </p>

  <label class="nm-field">
    <span class="field-label">If you do not answer</span>
    <select bind:value={defaultAction} name="defaultAction" class="nm-text-input">
      {#each Object.entries(ACTIONS) as [value, label] (value)}<option {value}>{label}</option>{/each}
    </select>
  </label>

  <label class="nm-field">
    <span class="field-label">Seconds to wait</span>
    <input type="number" name="autoSelectSeconds" min="3" max="600" bind:value={autoSelectSeconds} class="nm-text-input" />
    <span class="note">Between 3 and 600. Not used when jkai waits for you.</span>
  </label>

  <div class="end">
    <button class="nm-save-btn" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
    <span role="status">
      {#if result?.approvalsSaved}<span class="ok">Saved.</span>{/if}
      {#if result?.approvalsError}<span class="bad">Not saved: {result.approvalsError}</span>{/if}
    </span>
  </div>
</form>

<style>
  .form {
    display: grid;
    gap: 20px;
  }
  .now {
    margin: 0;
  }
  .end {
    display: flex;
    align-items: center;
    gap: 14px;
  }
  .ok {
    color: var(--success);
  }
  .bad {
    color: var(--error);
  }
</style>
