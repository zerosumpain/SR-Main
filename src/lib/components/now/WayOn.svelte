<script lang="ts">
  // The end of the wall: four doors with a light on behind each, and what is
  // through it written in the light that falls out. They stand shut until they
  // come on screen, and then open. The floor is the page's footer.
  //
  // It hangs with the posters but has no track, so nothing is cut to it and it
  // is not on the rail: the end of the page simply comes up, as a footer does.
  import type { Snippet } from 'svelte';
  import { rambler, toggleRambler } from '$lib/landing/ramblers/visibility.svelte';
  import { scenery } from '$lib/landing/ramblers/scenery';
  import { useStage } from '$lib/now/stage.svelte';
  import HoldStill from './HoldStill.svelte';

  interface Props {
    /** The newest, at most two: a sheet of paper behind the door for each. */
    posts: { slug: string; title: string; publishedAt: string | null }[];
    isOwner: boolean;
  }
  let { posts, isOwner }: Props = $props();
  const arrive = useStage()?.arrive;

  const doors: { href: string; name: string; leaf: string; room: string; inside: Snippet; says: string | Snippet }[] = $derived([
    { href: '/projects', name: 'Projects', leaf: 'petrol', room: 'ink', inside: toys, says: "Things I've built: field studies, games and data tools." },
    { href: '/blog', name: 'Writing', leaf: 'burnt', room: 'olive', inside: papers, says: written },
    { href: '/health', name: 'Health', leaf: 'cream', room: 'rust', inside: heart, says: 'More of what my watch and phone have to say about me.' },
    { href: '/projects/engine-room', name: 'The engine room', leaf: 'olive', room: 'deep', inside: cogs, says: 'How the agents and the machines behind all this work.' },
  ]);
  const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/London' });

  /** A cog's outline round 0, 0: `n` square teeth. */
  function cog(n: number, r: number, tooth: number): string {
    const at = (turn: number, far: number) => `${(Math.cos(turn * 2 * Math.PI) * far).toFixed(1)} ${(Math.sin(turn * 2 * Math.PI) * far).toFixed(1)}`;
    return `M${Array.from({ length: n }, (_, i) => [at((i - 0.27) / n, r), at((i - 0.2) / n, r + tooth), at((i + 0.2) / n, r + tooth), at((i + 0.27) / n, r)].join('L')).join('L')}Z`;
  }
</script>

{#snippet toys()}
  <rect x="138" y="212" width="118" height="88" fill="var(--c-orange)" />
  <circle cx="197" cy="172" r="40" fill="var(--c-pale)" />
  <path d="M150 132H244L197 58Z" fill="var(--c-cream)" />
{/snippet}
{#snippet papers()}
  {#each posts.length ? posts : [null] as p, i (i)}
    <g transform="translate({i ? 214 : 178} {i ? 156 : 40}) rotate({i ? 8 : -6})">
      <rect x="-46" width="92" height="120" fill="var(--c-paper)" />
      {#if p}<path d="M-32 22H22M-32 46H32M-32 62H28M-32 78H32M-32 94H4" stroke="var(--c-ink)" stroke-width="6" />{/if}
      <circle cy="9" r="6" fill="var(--c-orange)" />
    </g>
  {/each}
{/snippet}
{#snippet heart()}
  <path d="M198 250C124 192 118 148 128 124C140 90 180 90 198 126C216 90 256 90 268 124C278 148 272 192 198 250Z" transform="translate(28 34) scale(0.8)" fill="var(--c-orange)" />
{/snippet}
{#snippet cogs()}
  <g transform="translate(178 226)"><path class="cog" d={cog(12, 62, 15)} fill="var(--c-orange)" /><circle r="20" fill="var(--c-deep)" /></g>
  <g transform="translate(210 116)"><path class="cog back" d={cog(8, 38, 15)} fill="var(--c-cream)" /><circle r="13" fill="var(--c-deep)" /></g>
{/snippet}
{#snippet written()}
  {#if posts.length}
    <ul class="posts">
      {#each posts as p (p.slug)}
        <li><a href="/blog/{p.slug}">{p.title}</a>{#if p.publishedAt}<span>{day(p.publishedAt)}</span>{/if}</li>
      {/each}
    </ul>
  {:else}
    <p>Everything I've written down.</p>
  {/if}
{/snippet}

<section class="poster way" data-ground="orange" data-rambler="writing" aria-labelledby="way-label">
  <header>
    <h2 class="label" id="way-label">The way on</h2>
    <h3 class="title">Four doors, none of them locked</h3>
  </header>
  <ul class="doors">
    {#each doors as d, i (d.href)}
      <!-- The rambler walks along the foot of the doors, where there are no words. -->
      <li class="door" style="--i: {i}; --room: var(--c-{d.room}); --leaf: var(--c-{d.leaf})" {@attach arrive}>
        <div class="opening" aria-hidden="true">
          <svg viewBox="0 0 280 300" preserveAspectRatio="xMidYMax slice">{@render d.inside()}</svg>
          <div class="leaf"><i></i><i></i><b></b></div>
        </div>
        <div class="light" use:scenery>
          <h4><a href={d.href}>{d.name}</a></h4>
          {#if typeof d.says === 'string'}<p>{d.says}</p>{:else}{@render d.says()}{/if}
        </div>
      </li>
    {/each}
  </ul>
  <footer class="floor" data-ground="petrol" data-rambler="footer">
    <nav aria-label="Footer">
      <ul>
        <li><a href="https://github.com/jkrup" target="_blank" rel="noopener">GitHub</a></li>
        <li><a href="mailto:john@strangeramblings.com">Email</a></li>
        <li><a href="/rss.xml">RSS</a></li>
        <li><a href="https://library.strangeramblings.com">Library</a></li>
        {#if isOwner}<li><a href="/admin">Admin</a></li>{/if}
        <li><a href="/privacy">Privacy</a></li>
        <li><a href="/tos">Terms</a></li>
      </ul>
    </nav>
    <div class="last" class:beside={isOwner}>
      <p class="say">strange ramblings, a personal project, built with agents</p>
      <div class="him">
        <button type="button" data-rambler-hover="tuck" onclick={toggleRambler}>{rambler.hidden ? 'Bring back the rambler' : 'Tuck in the rambler'}</button>
        <a href="/rambler" data-rambler-hover="explain">How he works</a>
        <HoldStill />
      </div>
    </div>
  </footer>
</section>

<style>
  .way { --door: clamp(230px, 39svh, 420px); --side: 7%; --jamb: 11px; --title: clamp(2.5rem, 5.15cqi, 6.5rem); container-type: inline-size; overflow: clip; position: relative; }
  header { display: grid; gap: 14px; padding: var(--gutter) var(--gutter) clamp(28px, 4cqi, 60px); }
  ul { list-style: none; margin: 0; padding: 0; }

  /* Each has its own piece of wall and floor, so that they can stand in one row or in two. */
  .doors { display: flex; padding: 0 calc(var(--gutter) - 0.9cqi); background: linear-gradient(var(--p-ground) var(--door), var(--c-petrol) 0); }
  .door { position: relative; flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; padding: 0 0.9cqi; }
  .opening { position: relative; flex: none; box-sizing: border-box; height: var(--door); margin: 0 var(--side); overflow: hidden; background: var(--room); border: solid var(--c-ink); border-width: var(--jamb) var(--jamb) 0; perspective: 900px; }
  .opening svg { display: block; width: 100%; height: 100%; }
  .leaf { position: absolute; inset: 0; background: var(--leaf); transform-origin: 0 50%; transform: rotateY(-68deg); transition: transform 0.9s cubic-bezier(0.3, 0.9, 0.3, 1) calc(var(--i) * 0.12s); }
  /* Two panels and a knob. */
  .leaf i { position: absolute; inset: 8% 14% 54%; background: color-mix(in srgb, var(--leaf) 78%, var(--c-ink)); }
  .leaf i + i { inset: 54% 14% 8%; }
  .leaf b { position: absolute; right: 5%; top: 49%; width: 14px; height: 14px; border-radius: 50%; background: var(--c-ink); }

  /* What falls out of it, on the floor. */
  .light { --p-text: var(--c-ink); --p-soft: color-mix(in srgb, var(--c-ink) 84%, var(--c-paper)); position: relative; isolation: isolate; flex: 1; padding: 22px calc(var(--side) + var(--jamb) + 4px) 34px; color: var(--c-ink); }
  .light::before { content: ''; position: absolute; z-index: -1; inset: 0; background: var(--c-paper); clip-path: polygon(calc(var(--side) + var(--jamb)) 0, calc(100% - var(--side) - var(--jamb)) 0, 100% 100%, 0 100%); transition: clip-path 0.7s cubic-bezier(0.3, 0.9, 0.3, 1) calc(var(--i) * 0.12s + 0.1s); }
  .light h4 { margin: 0 0 10px; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: clamp(1.5rem, 3cqi, 3.25rem); line-height: 0.95; letter-spacing: var(--tracking-title); text-transform: uppercase; }
  .light p { margin: 0; font-size: var(--fs-body); line-height: 1.4; }
  .light a { color: inherit; text-decoration: none; }
  /* The whole door is the link. The posts have links of their own, over it. */
  .light h4 a::after { content: ''; position: absolute; inset: calc(-1 * var(--door)) 0 0; }
  .posts { position: relative; display: grid; gap: 8px; font-size: var(--fs-body); line-height: 1.3; }
  .posts a { text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 0.2em; }
  .posts a:hover { text-decoration-thickness: 3px; }
  .posts span { display: block; font-size: var(--fs-body-sm); color: var(--p-soft); }

  .door:hover .leaf, .door:focus-within .leaf { transform: rotateY(-80deg); transition-delay: 0s; transition-duration: 0.4s; }
  .door:global([data-wait]) .leaf { transform: none; }
  .door:global([data-wait]) .light::before { clip-path: polygon(20% 0, 80% 0, 80% 0, 20% 0); }

  .cog { animation: turn 24s linear infinite; }
  .back { animation-duration: 16s; animation-direction: reverse; }
  @keyframes turn { to { transform: rotate(1turn); } }

  .floor { padding: clamp(28px, 4cqi, 56px) var(--gutter) var(--gutter); }
  nav ul { display: flex; gap: clamp(12px, 1.6cqi, 24px); }
  nav li { flex: 1 1 0; min-width: 0; }
  nav a { display: flex; align-items: center; min-height: 56px; border-top: 4px solid var(--p-text); color: inherit; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-num-md); letter-spacing: -0.035em; text-decoration: none; }
  nav a:hover { color: var(--p-mark); border-color: var(--p-mark); }
  .last { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 18px 40px; margin-top: clamp(20px, 3cqi, 44px); }
  /* jkai is in that corner, for me. */
  .beside { padding-right: 64px; }
  .him { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 24px; }
  .him > button:not(:global(.hold)), .him > a { min-height: 44px; display: inline-flex; align-items: center; padding: 0; border: 0; background: none; color: inherit; font: inherit; font-size: var(--fs-body); text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 0.25em; cursor: pointer; }
  .him > :is(button, a):hover { text-decoration-thickness: 3px; }

  @media (max-width: 820px) {
    .way { --door: 196px; --jamb: 7px; --title: 2.625rem; }
    .doors { flex-wrap: wrap; background: none; padding: 0; }
    .door { flex: 0 0 50%; padding: 0 10px; background: linear-gradient(var(--p-ground) var(--door), var(--c-petrol) 0); }
    .door:nth-child(n + 3) { padding-top: 34px; background: linear-gradient(var(--p-ground) calc(var(--door) + 34px), var(--c-petrol) 0); }
    .light { padding-bottom: 24px; }
    .light p, .posts { font-size: var(--fs-body-sm); }
    nav ul { flex-wrap: wrap; gap: 0 16px; }
    nav li { flex: 1 1 calc(50% - 16px); }
  }
</style>
