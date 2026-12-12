<script lang="ts">
  import type { PageData } from './$types';
  import WelcomeFrame from '$lib/components/welcome/WelcomeFrame.svelte';
  import GoogleButton from '$lib/components/welcome/GoogleButton.svelte';

  let { data }: { data: PageData } = $props();

  const until = $derived(
    data.valid
      ? new Date(data.expiresAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })
      : '',
  );
</script>

<svelte:head>
  <title>You're invited — Strange Ramblings</title>
  <meta name="robots" content="noindex" />
  <meta name="referrer" content="no-referrer" />
</svelte:head>

<WelcomeFrame
  path="/welcome"
  kicker={data.valid ? 'An invitation' : 'Invitation'}
  title={data.valid ? (data.name ? `Hello, ${data.name.split(/\s+/)[0]}.` : 'Hello.') : 'This link has run out.'}
  lede={data.valid
    ? `${data.inviter} has invited you to strange ramblings.`
    : 'It may have been used already, or expired. If you’ve already accepted it, just sign in. Otherwise ask John for a new one — or ask for access below.'}
>
  {#if data.valid}
    {#if data.gets.length}
      <section class="card" data-card="gets">
        <div class="card-head"><h2 class="card-title as-text">What you get</h2></div>
        <ul class="gets">
          {#each data.gets as g}
            <li>
              <strong>{g.label}</strong>
              {#if g.description}<span>{g.description}</span>{/if}
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    <section class="card" data-card="accept">
      <div class="card-head"><h2 class="card-title as-text w-title-row"><span class="w-num">01</span>Sign in with Google</h2></div>
      <p class="card-body">
        {#if data.forEmail}
          This invite is for <strong>{data.forEmail}</strong> — sign in with that Google account.
        {:else}
          Use whichever Google account you'd like to sign in with from now on.
        {/if}
        After that you'll set up the iPhone app.
      </p>
      <GoogleButton callbackUrl="/welcome" label="Accept with Google" />
      <p class="note">The link works once and expires on {until}.</p>
    </section>
  {:else}
    <section class="card" data-card="signin">
      <div class="card-head"><h2 class="card-title as-text">Already accepted?</h2></div>
      <GoogleButton callbackUrl="/welcome" />
    </section>

    <div class="actions">
      <a class="btn" href="/welcome#request">Ask for access</a>
    </div>
  {/if}
</WelcomeFrame>

<style>
  .gets { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
  .gets li { display: flex; flex-direction: column; gap: 2px; font-size: var(--fs-body-sm); }
  .gets strong { color: var(--text-primary); }
  .gets span { color: var(--text-secondary); font-size: var(--fs-body-sm); }
</style>
