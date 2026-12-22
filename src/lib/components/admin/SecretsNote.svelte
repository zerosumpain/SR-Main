<script lang="ts">
  /**
   * Keys live in three stores with different rules, on three pages. This line
   * on each says which page takes which, so a key is not pasted into the wrong one.
   */
  import { page } from '$app/state';
  import { adminPages } from '$lib/nav/admin-nav';

  const PAGES = ['/admin/ai/keys', '/admin/ai/apis', '/admin/connections/credentials'];
  const pages = adminPages();
  const rows = PAGES.map((href) => pages.find((p) => p.href === href)!);
</script>

<nav class="keys" aria-label="Where each key goes">
  <span class="ask">Looking for a different key?</span>
  {#each rows as r (r.href)}
    <span class="one">
      {#if page.url.pathname === r.href}<strong>{r.label}</strong>{:else}<a href={r.href}>{r.label}</a>{/if}
      <span class="what">{r.blurb}</span>
    </span>
  {/each}
</nav>

<style>
  .keys {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 26px;
    margin-bottom: 20px;
    padding: 12px 0;
    border-block: 1px solid var(--line-hair);
    font-size: var(--fs-label);
    line-height: 1.5;
    color: var(--text-secondary);
  }
  .ask {
    color: var(--text-primary);
    font-weight: 600;
  }
  strong {
    color: var(--text-primary);
  }
  a {
    color: var(--accent-text);
    text-decoration: underline;
    text-underline-offset: 3px;
  }
  a:hover {
    color: var(--accent-hover);
  }
  a:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
</style>
