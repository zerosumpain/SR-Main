<svelte:head><title>Approvals — Admin</title></svelte:head>
<script lang="ts">
  import type { PageData, ActionData } from './$types';
  import { enhance } from '$app/forms';
  import PageWrap from '$lib/components/admin/PageWrap.svelte';
  import PageHeader from '$lib/components/admin/PageHeader.svelte';

  let { data, form }: { data: PageData; form: ActionData } = $props();
  let defaultAction = $state(data.settings.defaultAction);
  let autoSelectSeconds = $state(Math.round(data.settings.autoSelectMs / 1000));
  let saving = $state(false);

  const ACTIONS: Record<string, string> = {
    none: 'Wait for me',
    approve: 'Approve it once',
    approve_always: 'Approve it, and every one like it from now on',
    deny: 'Refuse it',
  };
</script>

<PageWrap>
  {#snippet head()}
    <PageHeader
      title="Approvals"
      sub="What jkai does if you do not answer an approval prompt, and how long it waits."
    />
  {/snippet}

  <form
    class="nm-sec form"
    method="POST"
    action="?/save"
    use:enhance={() => {
      saving = true;
      return async ({ update }) => {
        await update({ reset: false });
        saving = false;
      };
    }}
  >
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
        {#if form?.saved}<span class="ok">Saved.</span>{/if}
        {#if form?.error}<span class="bad">Not saved: {form.error}</span>{/if}
      </span>
    </div>
  </form>
</PageWrap>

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
