<script lang="ts">
  // PageFoot — the end of every page: the real routes this chapter accounts for, then the
  // way on. Reading order lives in lib/nav.ts, so the next stop is always derived.
  //
  // "Next" is the big target, a poster on the ground of the part it leads into, carrying
  // that chapter's question, because a question is a better reason to keep reading than a
  // title. Native API lists every endpoint itself, so it doesn't repeat them here.
  import { page } from '$app/state';
  import { B, neighbours, PARTS } from '../lib/nav';
  import OnTheSite from './OnTheSite.svelte';
  import Band from './kit/Band.svelte';
  import Word from './kit/Word.svelte';

  const nav = $derived(neighbours(page.url.pathname));
  const leaf = $derived(page.url.pathname.replace(/\/$/, '').slice(B.length + 1));
  const routes = $derived(
    leaf === 'app/api' ? [] : ((page.data.facts?.routes ?? []) as Array<{ leaf: string; path: string; kind: 'api' | 'page'; methods: string[]; who: 'owner' | 'members' | 'phone' | 'service'; what: string }>).filter((r) => r.leaf === leaf),
  );

  // What to say about the next stop: a leaf's question, or a part's claim.
  const nextInfo = $derived.by(() => {
    const n = nav.next;
    if (!n) return null;
    const p = n.part ? PARTS.find((x) => x.id === n.part) : null;
    const l = p?.leaves.find((x) => n.href.endsWith(`/${x.slug}`));
    const i = p && l ? p.leaves.indexOf(l) : -1;
    return {
      part: p?.id,
      kicker: p ? (l ? `Next, ${p.name} chapter ${i + 1}` : `Next, part ${PARTS.indexOf(p) + 1}`) : 'Next',
      title: l ? l.label : p ? p.name : n.label,
      ask: l ? l.ask : p?.strap ?? '',
    };
  });
</script>

{#if routes.length}<Band ground="ink"><OnTheSite {routes} /></Band>{/if}

{#if nav.next && nextInfo}
  <Band ground="part" part={nextInfo.part} pad="none" fade>
    <a class="next" href={nav.next.href}>
      <span class="label">{nextInfo.kicker}</span>
      <Word text={nextInfo.title} level={2} cap="26svh" />
      <span class="n-ask">
        <span class="say">{nextInfo.ask}</span>
        <svg class="n-arrow" viewBox="0 0 100 80" aria-hidden="true"><path d="M0 26H54V0L100 40L54 80V54H0Z" /></svg>
      </span>
    </a>
  </Band>
{/if}
{#if nav.prev}
  <Band ground="cream" pad="tight"><p class="say n-prev"><a href={nav.prev.href}>Back to {nav.prev.label}</a></p></Band>
{/if}

<style>
  .next { display: grid; gap: clamp(18px, 2vw, 30px); padding: var(--gutter) var(--gutter) clamp(28px, 3vw, 48px); margin-inline: calc(-1 * var(--gutter)); text-decoration: none; color: inherit; }
  .next:focus-visible { outline-offset: -6px; }
  .n-ask { display: flex; align-items: center; justify-content: space-between; gap: 24px; padding-top: clamp(14px, 1.6vw, 24px); border-top: 4px solid var(--p-text); }
  .n-arrow { flex: none; width: clamp(64px, 9cqi, 150px); fill: var(--p-mark); transition: transform 0.4s var(--er-ease); }
  .next:hover .n-arrow { transform: translateX(-14px) scale(1.08); }
</style>
