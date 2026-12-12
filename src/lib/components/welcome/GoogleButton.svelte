<script lang="ts">
  // The "Continue with Google" button, as one component so the welcome pages
  // and the sign-in page cannot drift apart. The four-colour "G" is Google's
  // mark and its colours are required by Google's sign-in branding rules, so
  // they stay as SVG fills (drawing, not styling); the button around it is the
  // system's: radius 0, a neutral ground, hairline border, accent on hover.
  import { signIn } from '@auth/sveltekit/client';

  let {
    callbackUrl = '/welcome',
    label = 'Continue with Google',
    authorizationParams,
  }: { callbackUrl?: string; label?: string; authorizationParams?: Record<string, string> } = $props();

  let loading = $state(false);

  function go() {
    loading = true;
    signIn('google', { callbackUrl }, authorizationParams);
  }
</script>

<button class="google" type="button" onclick={go} disabled={loading}>
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" />
    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
  </svg>
  {loading ? 'Redirecting…' : label}
</button>

<style>
  .google {
    width: 100%;
    padding: 0.8rem 1rem;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.75rem;
    font-family: var(--font-body);
    font-size: var(--fs-body-sm);
    font-weight: 500;
    color: var(--text-primary);
    background: var(--bg);
    border: 1px solid var(--line-strong);
    border-radius: 0;
    cursor: pointer;
    transition: border-color var(--t-border) var(--ease-out);
  }
  .google:hover:not(:disabled) { border-color: var(--accent); }
  .google:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .google:disabled { opacity: 0.6; cursor: default; }
</style>
