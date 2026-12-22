<svelte:options css="injected" />

<script lang="ts">
  // The landing masthead every hero view shares: the name on two lines, then
  // the subtitle. Kept in one place because the rambler walks along the tops
  // of "strange ramblings" — the span carrying the text floor must stay real,
  // static inline text in every view, and the page's only h1.
  //
  // The subtitle is the owner's to edit (/admin/content/hero, stored as the
  // `landing.tagline` setting; the landing load supplies the default when it
  // is unset). It is plain text and always rendered as text, never as HTML.
  // Who he is and how the site is made is a second, fixed line, so an edit to
  // his own never loses it.
  import { scenery } from '$lib/landing/ramblers/scenery';

  let { tagline }: { tagline: string } = $props();
</script>

<h1 class="ht-title">JK’s<br /><span data-rambler-focus use:scenery={{ text: true }}>strange ramblings</span></h1>
<p class="ht-lede">{tagline}</p>
<p class="ht-who">
  I’m JK, a data professional. This is my personal project, and AI agents write, test and ship the code.
  <a href="/projects/engine-room/build">How that works</a>
</p>

<style>
  /* Typed weights and spacing stay: the front page keeps its own look (D8, D10). */
  .ht-title {
    margin: 0;
    font-family: var(--font-display);
    font-size: clamp(var(--fs-display-sm), 5vw, var(--fs-display-md));
    line-height: 0.9;
    letter-spacing: -0.04em;
    text-transform: uppercase;
  }
  .ht-lede {
    margin: 14px 0 0;
    font-size: var(--fs-body-lg);
    line-height: 1.4;
    color: rgba(237, 228, 212, 0.82);
    /* The line is the owner's (up to 200 characters): a pasted URL or other
       unbroken run wraps inside the column instead of running off a phone. */
    overflow-wrap: anywhere;
  }
  .ht-who {
    margin: 6px 0 0;
    font-family: var(--font-body);
    font-size: var(--fs-body-sm);
    line-height: 1.45;
    color: var(--ht-who, var(--on-ink-80));
  }
  .ht-who a {
    color: var(--ht-who-link, var(--accent-on-dark));
    text-underline-offset: 3px;
  }
  .ht-who a:focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 3px;
  }
  @media (max-width: 760px) {
    .ht-lede {
      font-size: var(--fs-body);
    }
  }
  @media print {
    .ht-title,
    .ht-lede,
    .ht-who,
    .ht-who a {
      color: #1a1008;
    }
  }
</style>
