<svelte:options css="injected" />

<script lang="ts">
  // A long list folded away on a phone and simply there on a desktop. It is
  // served open, so a browser without JavaScript gets the whole page, and shut
  // on a phone as the page wakes. Nothing here prints: the page's readings are
  // typed up (SnFair) and those are what print.
  import { onMount, type Snippet } from 'svelte';

  let { label, children }: { label: string; children: Snippet } = $props();
  let open = $state(true);
  onMount(() => {
    const phone = matchMedia('(max-width: 760px)');
    const fit = () => (open = !phone.matches);
    fit();
    phone.addEventListener('change', fit);
    return () => phone.removeEventListener('change', fit);
  });
</script>

<details class="sn-fold" bind:open>
  <summary>{label}</summary>
  {@render children()}
</details>

<style>
  summary {
    display: none;
  }
  @media (max-width: 760px) {
    summary {
      position: relative;
      display: flex;
      align-items: center;
      gap: 10px;
      font-family: var(--font-mono);
      font-size: var(--fs-label-xs);
      line-height: 32px;
      letter-spacing: 0.14em;
      text-transform: uppercase;
      color: var(--accent-ink);
      cursor: pointer;
      list-style: none;
    }
    summary::-webkit-details-marker {
      display: none;
    }
    /* A finger's height without taking a second rule. */
    summary::before {
      content: '';
      position: absolute;
      inset: -6px 0;
    }
    summary::after {
      content: '+';
      font-size: 18px;
      letter-spacing: 0;
      color: var(--accent-hover);
    }
    details[open] > summary::after {
      content: '\2212';
    }
    summary:focus-visible {
      outline: 2px solid var(--accent-hover);
      outline-offset: 4px;
      border-radius: 2px;
    }
  }
</style>
