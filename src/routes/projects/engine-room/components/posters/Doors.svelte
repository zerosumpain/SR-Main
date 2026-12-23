<script lang="ts">
  // Pick a door: the three parts, each a door in its own colour with its own drawing behind
  // it. The front page ends the same way, so a reader who came through that door knows these.
  import type { Snippet } from 'svelte';
  import Figure from '$lib/components/now/Figure.svelte';
  import Poster from '$lib/components/now/Poster.svelte';
  import { useStage } from '$lib/now/stage.svelte';
  import { app } from '../../lib/appState.svelte';
  import type { Hours } from '../../lib/day';
  import { cog, meshed } from '../../lib/gear';
  import { PARTS, href, type PartId } from '../../lib/nav';
  import { OVERVIEW_COPY as C } from '../../lib/story';
  import Eye from '../art/Eye.svelte';

  /** One live or counted figure for each part, and what it counts. */
  let { figures, cadence, hours }: { figures: Record<PartId, { value: number | null; unit?: string; label: string }>; cadence: number; hours: Hours } = $props();
  const arrive = useStage()?.arrive;

  const [big, small] = [{ n: 12, r: 74, tooth: 16 }, { n: 8, r: 46.7, tooth: 16 }];
  const INSIDE: Record<PartId, { room: string; leaf: string; art: Snippet }> = $derived({
    daydream: { room: 'petrol', leaf: 'pale', art: eye },
    build: { room: 'rust', leaf: 'orange', art: cogs },
    app: { room: 'olive', leaf: 'leaf', art: phone },
  });
</script>

{#snippet eye()}<div class="peep"><Eye {cadence} {hours} tiny /></div>{/snippet}
{#snippet cogs()}<svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMax slice">
  <g transform="translate(158 176)"><path class="cog" d={cog(big, 0, 24)} fill-rule="evenodd" fill="var(--c-orange)" /></g>
  <g transform="translate({(158 + 136.7 * Math.cos(-0.7)).toFixed(1)} {(176 + 136.7 * Math.sin(-0.7)).toFixed(1)})"><path class="cog back" d={cog(small, meshed(big, 0, -0.7 / (2 * Math.PI), small), 16)} fill-rule="evenodd" fill="var(--c-cream)" /></g></svg>
{/snippet}
{#snippet phone()}<svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMax slice">
  <rect x="138" y="44" width="124" height="226" rx="18" fill="var(--c-ink)" /><path d="M150 68H250V246H150Z" fill="var(--c-cream)" /><path d="M162 82H238V116H162Z" fill="var(--c-orange)" /><path d="M162 128H196V162H162ZM204 128H238V162H204Z" fill="var(--c-petrol)" />
  <path d="M60 220C140 250 260 250 340 220V320H60Z" fill="var(--c-petrol)" /></svg>
{/snippet}

<Poster id="er-doors" ground="cream" label="Three parts, {PARTS.reduce((n, p) => n + p.leaves.length, 0)} chapters" bare>
  <div class="pick">
    <div class="p-head">
      <h3 class="title">Pick a door</h3>
      <p class="say">{app.narrative === 'eli5' ? C.hero.plain : C.hero.eng}</p>
    </div>
    <ul class="p-doors">
      {#each PARTS as p, i (p.id)}
        {@const d = INSIDE[p.id]}
        {@const f = figures[p.id]}
        <li class="door" style="--i: {i}; --room: var(--c-{d.room}); --leaf: var(--c-{d.leaf})" {@attach arrive}>
          <div class="opening" aria-hidden="true">
            {@render d.art()}
            <div class="leaf"><i></i><i></i><b></b></div>
          </div>
          <div class="light">
            <h4><a href={href(p.id)}>{p.name}</a></h4>
            <p class="strap">{p.strap}.</p>
            <p class="count"><Figure value={f.value} unit={f.unit} /><span>{f.label}</span></p>
            <ol>{#each p.leaves as l (l.slug)}<li><a href={href(p.id, l.slug)}>{l.ask}</a></li>{/each}</ol>
          </div>
        </li>
      {/each}
    </ul>
  </div>
</Poster>

<style>
  .pick { --door: clamp(200px, 34svh, 400px); --side: 6%; --jamb: 12px; flex: 1; display: flex; flex-direction: column; gap: clamp(24px, 3svh, 44px); }
  .p-head { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 16px clamp(28px, 4cqi, 64px); padding: 0 var(--pad); }
  .title { --title: clamp(2.75rem, min(8cqi, 14svh), 8.5rem); flex: 1.2 1 420px; }
  .p-head .say { flex: 1 1 340px; font-size: var(--fs-body-lg); }
  ul, ol { list-style: none; margin: 0; padding: 0; }
  .p-doors { flex: 1; display: flex; background: linear-gradient(var(--p-ground) var(--door), var(--c-orange) 0); padding: 0 calc(var(--pad) - 1cqi); }
  .door { position: relative; flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; padding: 0 1cqi; }
  .opening { position: relative; flex: none; box-sizing: border-box; height: var(--door); margin: 0 var(--side); overflow: hidden; background: var(--room); border: solid var(--p-text); border-width: var(--jamb) var(--jamb) 0; perspective: 1100px; }
  .opening svg { display: block; width: 100%; height: 100%; }
  .peep { height: 100%; box-sizing: border-box; padding: 9% 13% 9% 24%; }
  .leaf { position: absolute; inset: 0; background: var(--leaf); transform-origin: 0 50%; transform: rotateY(-72deg); transition: transform 0.9s cubic-bezier(0.3, 0.9, 0.3, 1) calc(var(--i) * 0.14s); }
  .leaf i { position: absolute; inset: 8% 14% 54%; background: color-mix(in srgb, var(--leaf) 78%, var(--c-ink)); }
  .leaf i + i { inset: 54% 14% 8%; }
  .leaf b { position: absolute; right: 5%; top: 49%; width: 16px; height: 16px; border-radius: 50%; background: var(--c-ink); }

  .light { --p-text: var(--c-ink); --p-soft: color-mix(in srgb, var(--c-ink) 84%, var(--c-paper)); position: relative; isolation: isolate; flex: 1; display: grid; align-content: start; gap: 12px; padding: 24px calc(var(--side) + var(--jamb) + 6px) 34px; color: var(--c-ink); }
  .light::before { content: ''; position: absolute; z-index: -1; inset: 0; background: var(--c-paper); clip-path: polygon(calc(var(--side) + var(--jamb)) 0, calc(100% - var(--side) - var(--jamb)) 0, 100% 100%, 0 100%); transition: clip-path 0.7s cubic-bezier(0.3, 0.9, 0.3, 1) calc(var(--i) * 0.14s + 0.1s); }
  h4 { margin: 0; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: clamp(2rem, 4.2cqi, 4.25rem); line-height: 0.92; letter-spacing: var(--tracking-title); text-transform: uppercase; }
  .light p { margin: 0; }
  .strap { font-size: var(--fs-body-lg); font-weight: 600; line-height: 1.3; }
  .light a { color: inherit; text-decoration: none; }
  .light h4 a::after { content: ''; position: absolute; inset: calc(-1 * var(--door)) 0 0; }
  .count { display: flex; align-items: center; gap: 14px; font-size: var(--fs-body); line-height: 1.3; }
  .count :global(.figure) { flex: none; font-size: clamp(2.25rem, 3.8cqi, 3.75rem); }
  ol { position: relative; display: grid; gap: 7px; font-size: var(--fs-body); line-height: 1.3; }
  ol a { text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 0.2em; }
  ol a:hover { text-decoration-thickness: 3px; }

  .door:hover .leaf, .door:focus-within .leaf { transform: rotateY(-84deg); transition-delay: 0s; transition-duration: 0.4s; }
  .door:global([data-wait]) .leaf { transform: none; }
  .door:global([data-wait]) .light::before { clip-path: polygon(20% 0, 80% 0, 80% 0, 20% 0); }
  .cog { animation: turn 24s linear infinite; }
  .back { animation-duration: 16s; animation-direction: reverse; }
  @keyframes turn { to { transform: rotate(1turn); } }

  @media (max-width: 820px) {
    .pick { --door: 190px; }
    .p-doors { flex-direction: column; background: none; padding: 0; }
    .door { padding: 0 var(--pad); background: linear-gradient(var(--p-ground) var(--door), var(--c-orange) 0); }
    .door + .door { padding-top: 30px; background: linear-gradient(var(--p-ground) calc(var(--door) + 30px), var(--c-orange) 0); }
  }
</style>
