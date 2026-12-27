<script lang="ts">
  import { enhance } from '$app/forms';
  import type { ActionData, PageData } from './$types';
  import WelcomeFrame from '$lib/components/welcome/WelcomeFrame.svelte';
  import GoogleButton from '$lib/components/welcome/GoogleButton.svelte';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  // ── Signed out: the request form ─────────────────────────────────────────
  let sending = $state(false);
  const requestError = $derived(form && 'requestError' in form ? form.requestError : '');
  const badField = $derived(form && 'field' in form ? form.field : null);
  const values = $derived(form && 'values' in form ? form.values : null);
  const requested = $derived(!!(form && 'requested' in form && form.requested));

  // ── Signed in: pairing and sharing ───────────────────────────────────────
  type Pair = { qr: string; code: string; expiresAt: number };
  let pairLocal = $state<Pair | null>(null);
  let pairError = $state('');
  let pairing = $state(false);
  // Without JavaScript the action's result arrives as `form`; with it, the
  // enhance callback keeps it here so a later sharing toggle cannot wipe it.
  const pair = $derived<Pair | null>(pairLocal ?? (form && 'pair' in form ? (form.pair as Pair) : null));

  let sharingLocal = $state<boolean | null>(null);
  let sharingError = $state('');
  let saving = $state(false);
  const sharing = $derived<boolean | null>(
    sharingLocal ?? (form && 'sharing' in form ? (form.sharing as boolean) : data.signedIn ? data.sharing : null),
  );

  // Ticking clock for the code's countdown. The interval handle is a plain
  // `let`, never $state (svelte5-pitfalls §1).
  let now = $state(Date.now());
  $effect(() => {
    if (!pair) return;
    const timer = setInterval(() => (now = Date.now()), 1000);
    return () => clearInterval(timer);
  });
  const left = $derived(pair ? Math.max(0, Math.round((pair.expiresAt - now) / 1000)) : 0);
  const clock = $derived(`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`);

  const firstName = $derived(data.signedIn ? data.name.split(/\s+/)[0] : '');

  // ── Your data: delete what the app uploaded ───────────────────────────────
  // Two steps: the first button only opens the confirm, which says what goes
  // and what stays and asks for the word typed. The server checks the word
  // again; the page is never trusted to have asked.
  let confirmOpen = $state(false);
  let confirmWord = $state('');
  let deleting = $state(false);
  let deleteError = $state('');
  let deletedLocal = $state<{ trailRows: number } | null>(null);
  const deleted = $derived<{ trailRows: number } | null>(
    deletedLocal ?? (form && 'deleted' in form ? (form.deleted as { trailRows: number }) : null),
  );
  const deleteFormError = $derived(deleteError || (form && 'deleteError' in form ? String(form.deleteError) : ''));
</script>

<svelte:head>
  <title>Welcome — Strange Ramblings</title>
  <meta name="robots" content="noindex" />
</svelte:head>

<WelcomeFrame
  path="/welcome"
  kicker={data.signedIn ? `Welcome, ${firstName}` : 'Welcome'}
  title={data.signedIn ? 'Let’s get you set up.' : 'Come on in.'}
  lede={data.signedIn
    ? 'Three steps, about five minutes. Your phone does the rest.'
    : 'strange ramblings is John’s corner of the internet — and, for family and friends, the home of the SR iPhone app and the family map. Getting in takes a couple of minutes.'}
>
  {#if !data.signedIn}
    <ol class="w-how" aria-label="How it works">
      <li><span class="w-num">01</span><span>Ask for access, or open the invite link John sent you.</span></li>
      <li><span class="w-num">02</span><span>Sign in with Google, using the same address.</span></li>
      <li><span class="w-num">03</span><span>Come back here to set up the app.</span></li>
    </ol>

    <section class="card" data-card="app-code">
      <div class="card-head"><h2 class="card-title as-text">Got the app? Scan this</h2></div>
      <p class="card-body">
        In the SR app, tap <strong>Scan the code</strong> and point the camera here. Your phone signs in with its own
        Apple ID — if John has already added you to the family, you're straight in, health and location and all.
        Anyone else gets the request below sent from the phone.
      </p>
      <div class="w-qr">
        <img src={data.appQr} alt="Code for the SR app: sign in from your phone" width="260" height="260" />
      </div>
    </section>

    <section class="card" data-card="signin">
      <div class="card-head"><h2 class="card-title as-text">Invited or approved?</h2></div>
      <p class="card-body">Sign in with the Google account John knows about, and you'll land back here to get set up.</p>
      <GoogleButton callbackUrl="/welcome" />
    </section>

    <section class="card" data-card="request" id="request">
      <div class="card-head"><h2 class="card-title as-text">Ask for access</h2></div>
      {#if requested}
        <p class="card-body lead" role="status">
          Thanks — John has your request. When he says yes, come back to this page and sign in with Google.
        </p>
      {:else}
        <p class="card-body">John reads every one. Use the Google address you'll sign in with.</p>
        <form
          method="POST"
          action="?/request"
          class="request"
          use:enhance={() => {
            sending = true;
            return async ({ update }) => {
              await update({ reset: false });
              sending = false;
            };
          }}
        >
          <label class="w-field">
            <span class="field-label">Your name</span>
            <input
              class="text-input"
              name="name"
              autocomplete="name"
              required
              maxlength="80"
              value={values?.name ?? ''}
              aria-invalid={badField === 'name'}
            />
          </label>
          <label class="w-field">
            <span class="field-label">Google email</span>
            <input
              class="text-input"
              type="email"
              name="email"
              autocomplete="email"
              inputmode="email"
              required
              maxlength="254"
              value={values?.email ?? ''}
              aria-invalid={badField === 'email'}
            />
          </label>
          <label class="w-field">
            <span class="field-label">What's it for? (optional)</span>
            <textarea class="text-input" name="message" maxlength="1000" aria-invalid={badField === 'message'}
              >{values?.message ?? ''}</textarea
            >
          </label>
          <label class="w-check">
            <input type="checkbox" name="app" checked />
            I'd like the iPhone app
          </label>
          <!-- A field no person sees; a bot that fills it is thanked and ignored. -->
          <label class="hp" aria-hidden="true">
            Website <input name="website" tabindex="-1" autocomplete="off" />
          </label>
          {#if requestError}<p class="err" role="alert">{requestError}</p>{/if}
          <div class="actions">
            <button class="cta" disabled={sending}>{sending ? 'Sending…' : 'Send request'}</button>
          </div>
        </form>
      {/if}
    </section>

    <section class="card" data-card="help">
      <div class="card-head"><h2 class="card-title as-text">Need help with the app?</h2></div>
      <p class="card-body">
        Email John at <a href="mailto:john@strangeramblings.com">john@strangeramblings.com</a>, whether something isn't
        working, you want to report a message, or you'd like your account deleted. The
        <a href="/privacy">privacy page</a> says what the app collects.
      </p>
    </section>
  {:else}
    <!-- 01 Install -->
    <section class="card" data-step="install">
      <div class="card-head"><h2 class="card-title as-text w-title-row"><span class="w-num">01</span>Install the app</h2></div>
      <p class="card-body">SR is in beta, so it comes through Apple's TestFlight app rather than the App Store.</p>
      {#if data.testflightUrl}
        <div class="actions">
          <a class="btn" href={data.testflightUrl} target="_blank" rel="noopener">Open TestFlight</a>
        </div>
        <p class="note">On your iPhone: install TestFlight first if it asks, then tap Install.</p>
      {:else}
        <p class="note">Ask John for a TestFlight invite — it goes to {data.email}.</p>
      {/if}
    </section>

    <!-- 02 Pair -->
    <section class="card" class:t-quiet={!data.canPair} data-step="pair">
      <div class="card-head"><h2 class="card-title as-text w-title-row"><span class="w-num">02</span>Pair your phone</h2></div>
      {#if !data.canPair}
        <p class="card-body">Ask John to add you to Family Circle — this step unlocks as soon as he does.</p>
      {:else}
        <p class="card-body">
          One code connects everything — chat, news, health and location. In the app, open
          <strong>Settings → Connections → Pair with a code</strong> and point the camera at it.
        </p>
        <p class="note">
          It only works on a phone signed in as you: the app checks, and anyone else's phone is turned away. Someone
          else pairs from their own sign-in here.
        </p>
        {#if pair && left > 0}
          <div class="w-qr">
            <img src={pair.qr} alt="Pairing code for {firstName}'s phone" width="260" height="260" />
          </div>
          <p class="note" data-pair-for>This code is for {firstName}'s phone.</p>
          <div class="code-row">
            <span class="note">Or type</span>
            <code class="code">{pair.code}</code>
          </div>
          <p class="note" aria-live="polite">Good for {clock}</p>
        {:else if pair}
          <p class="note">That code has expired.</p>
        {/if}
        {#if pairError}<p class="err" role="alert">{pairError}</p>{/if}
        <form
          method="POST"
          action="?/pair"
          use:enhance={() => {
            pairing = true;
            pairError = '';
            return async ({ result }) => {
              if (result.type === 'success' && result.data?.pair) {
                pairLocal = result.data.pair as Pair;
                now = Date.now();
              } else if (result.type === 'failure') {
                pairError = String(result.data?.pairError ?? 'That did not work.');
              } else if (result.type === 'error') {
                pairError = 'That did not work.';
              }
              pairing = false;
            };
          }}
        >
          <div class="actions">
            <button class={pair ? 'btn' : 'cta'} disabled={pairing}>
              {pairing ? 'Making a code…' : pair ? 'New code' : 'Show my pairing code'}
            </button>
          </div>
        </form>
      {/if}
    </section>

    <!-- 03 Location sharing -->
    <section class="card" class:t-quiet={!data.canPair} data-step="sharing">
      <div class="card-head"><h2 class="card-title as-text w-title-row"><span class="w-num">03</span>Location sharing</h2></div>
      {#if !data.canPair}
        <p class="card-body">Once you're in Family Circle, you can choose whether the family map shows where you are.</p>
      {:else}
        <p class="card-body">
          When it's on, the family map shows where you are and your journeys land in your own history. When it's
          off, your phone sends nothing. Change it here or in the app, any time.
        </p>
        <p class="note" data-sharing={sharing === null ? 'unknown' : sharing ? 'on' : 'off'}>
          {sharing === null ? 'Not set yet' : sharing ? 'Sharing is on' : 'Sharing is off'}
        </p>
        {#if sharingError}<p class="err" role="alert">{sharingError}</p>{/if}
        <form
          method="POST"
          action="?/sharing"
          use:enhance={() => {
            saving = true;
            sharingError = '';
            return async ({ result }) => {
              if (result.type === 'success' && typeof result.data?.sharing === 'boolean') {
                sharingLocal = result.data.sharing;
              } else if (result.type === 'failure') {
                sharingError = String(result.data?.sharingError ?? 'That did not work.');
              } else if (result.type === 'error') {
                sharingError = 'That did not work.';
              }
              saving = false;
            };
          }}
        >
          <input type="hidden" name="enabled" value={sharing ? 'false' : 'true'} />
          <div class="actions">
            <button class="btn" disabled={saving}>
              {saving ? 'Saving…' : sharing ? 'Turn sharing off' : 'Turn sharing on'}
            </button>
          </div>
        </form>
      {/if}
    </section>

    {#if data.isOwner}
      <p class="note"><a class="link" href="/admin/access/app">Every phone on the app →</a></p>
    {/if}

    {#if data.hasAppAccount}
      <!-- Your data: quiet, at the foot -->
      <section class="card t-quiet" data-card="your-data">
        <div class="card-head"><h2 class="card-title as-text">Your data</h2></div>
        {#if deleted}
          <p class="card-body lead" role="status">
            Deletion requested. Uploads and sharing are stopped and the app's raw copy is removed.
            The site and Health copies are being removed with automatic retries if a service is unavailable.
            Pairing stays blocked until every store has acknowledged deletion. Apple Health on your phone,
            named places, other location sources and account membership remain; backups expire separately.
          </p>
        {:else}
          <p class="card-body">
            Everything the SR app has uploaded for you lives on John's server. You can delete it all here, at any
            time.
          </p>
          {#if !confirmOpen}
            <div class="actions">
              <button type="button" class="btn" onclick={() => (confirmOpen = true)}>
                Delete my uploaded data…
              </button>
            </div>
          {:else}
            <div class="confirm" role="group" aria-labelledby="confirm-hd">
              <p id="confirm-hd" class="confirm-hd">This deletes, for good:</p>
              <ul>
                <li>every health record and location the app uploaded for you, on the app server;</li>
                <li>
                  this site's copy of your movement — the location history /home/people draws from your iPhone;
                </li>
                <li>your phone's pairing, so it stops uploading, and your location sharing (it turns off).</li>
              </ul>
              <p class="confirm-hd">It does not touch:</p>
              <ul>
                <li>Apple Health on your phone — nothing on the phone itself is deleted;</li>
                <li>location John's home system recorded through Life360, which is kept separately;</li>
                <li>places named on the family map, and your sign-in here.</li>
              </ul>
              <form
                method="POST"
                action="?/deleteData"
                use:enhance={() => {
                  deleting = true;
                  deleteError = '';
                  return async ({ result }) => {
                    if (result.type === 'success' && result.data?.deleted) {
                      deletedLocal = result.data.deleted as { trailRows: number };
                      sharingLocal = false;
                      pairLocal = null;
                    } else if (result.type === 'failure') {
                      deleteError = String(result.data?.deleteError ?? 'That did not work.');
                    } else if (result.type === 'error') {
                      deleteError = 'That did not work.';
                    }
                    deleting = false;
                  };
                }}
              >
                <label class="w-field">
                  <span class="field-label">Type “delete” to confirm</span>
                  <input
                    class="text-input"
                    name="confirm"
                    autocomplete="off"
                    autocapitalize="off"
                    spellcheck="false"
                    bind:value={confirmWord}
                  />
                </label>
                {#if deleteFormError}<p class="err" role="alert">{deleteFormError}</p>{/if}
                <div class="actions">
                  <button class="btn danger" disabled={deleting || confirmWord.trim().toLowerCase() !== 'delete'}>
                    {deleting ? 'Deleting…' : 'Delete it all'}
                  </button>
                  <button
                    type="button"
                    class="btn"
                    onclick={() => {
                      confirmOpen = false;
                      confirmWord = '';
                      deleteError = '';
                    }}>Keep it</button
                  >
                </div>
              </form>
            </div>
          {/if}
        {/if}
      </section>
    {/if}
  {/if}
</WelcomeFrame>

<style>
  .request {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .hp {
    position: absolute;
    left: -10000px;
    width: 1px;
    height: 1px;
    overflow: hidden;
  }
  .code-row {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 10px;
    justify-content: center;
  }
  .code-row .note {
    margin: 0;
  }
  .code {
    font-family: var(--font-code);
    font-size: var(--fs-body-sm);
    letter-spacing: 0.08em;
    padding: 4px 9px;
    background: var(--bg);
    border: 1px solid var(--line);
    border-radius: 0;
    overflow-wrap: anywhere;
    user-select: all;
  }
  .confirm {
    display: flex;
    flex-direction: column;
    gap: 10px;
    border-top: 1px solid var(--line-strong);
    padding-top: 14px;
  }
  .confirm .confirm-hd {
    margin: 0;
    font-family: var(--font-mono);
    font-size: var(--fs-label-xs);
    letter-spacing: var(--tracking-label);
    text-transform: uppercase;
    color: var(--text-primary);
  }
  .confirm ul {
    margin: 0;
    padding-left: 1.1rem;
    display: grid;
    gap: 5px;
    font-size: var(--fs-body-sm);
    line-height: 1.5;
    color: var(--text-secondary);
  }
  .confirm form {
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin-top: 6px;
  }
  /* The destructive action reads red before you hover it. */
  .confirm .btn.danger {
    color: var(--error);
    border-color: var(--error);
  }
</style>
