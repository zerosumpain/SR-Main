<script lang="ts">
  // What stands on a project's tile: one small flat drawing each, in the
  // palette's paints, with one thing in it that moves. A project without one
  // gets its family's block. They stop with the wall ("Hold still", off screen).
  import type { ProjectFamily } from '$lib/projects/views';
  import Block from './Block.svelte';

  let { of, family }: { of: string; family: ProjectFamily } = $props();

  const turn = (n: number) => (n * Math.PI) / 180;
  const pt = (x: number, y: number) => `${x.toFixed(1)} ${y.toFixed(1)}`;
  /** A cog's outline round 0, 0. */
  const cog = (n: number, r: number, t: number) =>
    `M${Array.from({ length: n }, (_, i) => [[-0.27, r], [-0.17, r + t], [0.17, r + t], [0.27, r]].map(([o, far]) => pt(Math.cos(turn(((i + o) / n) * 360)) * far, Math.sin(turn(((i + o) / n) * 360)) * far)).join('L')).join('L')}Z`;
  const hexagon = (x: number, y: number, r: number) => `M${Array.from({ length: 6 }, (_, i) => pt(x + Math.cos(turn(60 * i - 30)) * r, y + Math.sin(turn(60 * i - 30)) * r)).join('L')}Z`;
  /** A box seen from above one corner: its three sides, `h` high on a tile `w` wide. */
  const iso = (x: number, y: number, w: number, h: number) => ({
    top: `M${pt(x, y - h - w / 2)}L${pt(x + w, y - h)}L${pt(x, y - h + w / 2)}L${pt(x - w, y - h)}Z`,
    left: `M${pt(x - w, y - h)}L${pt(x, y - h + w / 2)}V${(y + w / 2).toFixed(1)}L${pt(x - w, y)}Z`,
    right: `M${pt(x + w, y - h)}L${pt(x, y - h + w / 2)}V${(y + w / 2).toFixed(1)}L${pt(x + w, y)}Z`,
  });
  const RING = Array.from({ length: 7 }, (_, i) => [120 + Math.cos(turn((i * 360) / 7 - 90)) * 52, 70 + Math.sin(turn((i * 360) / 7 - 90)) * 52] as const);
  const PAY = [22, 27, 31, 38, 44, 52, 63, 78, 98, 122];
  const COMB = [[0, 0], [1, 0], [-1, 0], [0.5, 0.866], [-0.5, 0.866], [0.5, -0.866], [-0.5, -0.866], [2, 0], [-2, 0], [1.5, -0.866], [-1.5, 0.866]] as const;
  const COMB_IN = ['orange', 'leaf', 'cream', 'leaf', 'deep', 'cream', 'leaf', 'deep', 'leaf', 'orange', 'cream'];
</script>

{#snippet cube(x: number, y: number, w: number, h: number, a: string, b: string, c: string)}
  {@const s = iso(x, y, w, h)}
  <path d={s.top} fill="var(--c-{a})" /><path d={s.left} fill="var(--c-{b})" /><path d={s.right} fill="var(--c-{c})" />
{/snippet}

{#snippet sheet(x: number, y: number, lines: string)}
  <g transform="translate({x} {y})"><rect width="58" height="74" fill="var(--p-text)" /><path d={lines} stroke="var(--p-ground)" stroke-width="4" /></g>
{/snippet}

{#snippet private_(seal: string)}
  <rect x="58" y="30" width="124" height="84" fill="var(--p-text)" />
  <path d="M58 30L120 82L182 30" fill="none" stroke="var(--p-ground)" stroke-width="5" />
  <circle class="a-beat" cx="120" cy="80" r="15" fill="var(--c-{seal})" />
{/snippet}

<svg class="art" viewBox="0 0 240 140" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
  {#if of === 'engine-room'}
    <g transform="translate(92 74)"><path class="a-spin" d={cog(12, 44, 11)} fill="var(--c-orange)" /><circle r="15" fill="var(--p-ground)" /></g>
    <g transform="translate(169 52)"><path class="a-spin a-back" d={cog(8, 27, 11)} fill="var(--p-text)" /><circle r="9" fill="var(--p-ground)" /></g>
  {:else if of === 'data-spine'}
    {#each [0, 1, 2, 3, 4] as i (i)}<path d="M{78 + i * 3} {12 + i * 25}H{162 - i * 3}L{154 - i * 3} {31 + i * 25}H{86 + i * 3}Z" fill="var(--c-ink)" />{/each}
    <g class="a-down"><circle cx="120" cy="21" r="8" fill="var(--c-orange)" /></g>
    <path d="M20 70H72M168 70H220" stroke="var(--c-deep)" stroke-width="5" stroke-dasharray="2 9" />
  {:else if of === 'spine'}
    {#each RING as [x, y], i (i)}
      <path d="M120 70L{x} {y}" stroke="var(--p-text)" stroke-width="4" />
      <circle class="a-blink" style="--i: {i}" cx={x} cy={y} r="10" fill="var(--c-petrol)" />
    {/each}
    <circle cx="120" cy="70" r="24" fill="var(--c-burnt)" /><circle cx="120" cy="64" r="7" fill="var(--c-paper)" /><path d="M107 84A13 13 0 0 1 133 84Z" fill="var(--c-paper)" />
  {:else if of === 'policy-engine'}
    {#each ['orange', 'cream', 'pale', 'leaf'] as c, i (c)}
      <rect x={54 + i * 40} y="16" width="12" height="108" fill="var(--c-deep)" />
      <rect class="a-lever" style="--i: {i}" x={44 + i * 40} y="58" width="32" height="20" fill="var(--c-{c})" />
    {/each}
  {:else if of === 'scs-earnings'}
    {#each PAY as h, i (i)}<rect class="a-grow" style="--i: {i}" x={21 + i * 20} y={140 - h} width="15" height={h} fill="var(--c-{h > 70 ? 'orange' : 'cream'})" />{/each}
    <path d="M14 70H226" stroke="var(--c-ink)" stroke-width="4" stroke-dasharray="9 7" />
  {:else if of === 'archetype'}
    {@render cube(120, 98, 74, 6, 'petrol', 'deep', 'ink')}
    {@render cube(82, 94, 17, 26, 'pale', 'petrol', 'deep')}
    {@render cube(158, 94, 17, 44, 'cream', 'leaf', 'olive')}
    <g class="a-hop">{@render cube(120, 112, 15, 18, 'orange', 'burnt', 'rust')}</g>
    <path d="M158 42V14L176 21L158 28" fill="var(--c-orange)" stroke="var(--c-cream)" stroke-width="3" />
  {:else if of === 'field-study-8'}{@render private_('burnt')}
  {:else if of === 'field-study-9'}{@render private_('petrol')}
  {:else if of === 'hex'}
    {#each COMB as [x, y], i (i)}<path class={i % 4 === 0 ? 'a-blink' : ''} style="--i: {i}" d={hexagon(120 + x * 42, 70 + y * 42, 22.5)} fill="var(--c-{COMB_IN[i]})" />{/each}
  {:else if of === 'marbler'}
    {#each [0, 1, 2, 3] as row (row)}{#each Array.from({ length: 7 - (row % 2) }, (_, i) => i) as i (i)}<circle cx={24 + (row % 2) * 16 + i * 32} cy={24 + row * 32} r="4.5" fill="var(--c-ink)" />{/each}{/each}
    {#each ['paper', 'deep', 'rust'] as c, i (c)}<g class="a-fall" style="--i: {i}"><circle cx={72 + i * 48} cy="-14" r="11" fill="var(--c-{c})" /></g>{/each}
  {:else if of === 'wildmind'}
    <circle class="a-rise" cx="176" cy="46" r="24" fill="var(--c-orange)" />
    <path d="M0 96C40 52 78 58 118 88C150 62 196 60 240 92V140H0Z" fill="var(--c-olive)" />
    <path d="M0 118C60 88 108 112 150 106C188 100 214 108 240 116V140H0Z" fill="var(--c-leaf)" />
    <path d="M70 114V92L86 78L102 92V114Z" fill="var(--c-cream)" /><rect x="82" y="98" width="9" height="16" fill="var(--c-ink)" />
    <g class="a-stroll"><path d="M132 116V104M144 116V106" stroke="var(--c-ink)" stroke-width="6" /><circle cx="132" cy="98" r="4.5" fill="var(--c-ink)" /><circle cx="144" cy="100" r="4.5" fill="var(--c-orange)" /></g>
  {:else if of === 'warm-little-pond'}
    <path d="M10 92L66 26H90L146 92Z" fill="var(--c-ink)" /><path d="M56 38L66 26H90L100 38L88 48L79 38L68 52Z" fill="var(--c-orange)" />
    <ellipse cx="134" cy="104" rx="122" ry="44" fill="var(--c-petrol)" />
    <g class="a-stroll"><rect x="62" y="84" width="52" height="26" rx="13" fill="var(--c-pale)" /><circle cx="80" cy="97" r="6" fill="var(--c-burnt)" /><circle cx="97" cy="97" r="6" fill="var(--c-burnt)" /></g>
    {#each [[186, 86, 11], [207, 98, 11], [186, 110, 11]] as [x, y, r], i (i)}<circle class={i === 1 ? 'a-blink' : ''} style="--i: {i}" cx={x} cy={y} {r} fill="var(--c-{i === 1 ? 'orange' : 'leaf'})" />{/each}
  {:else if of === 'supply-chain-monitor'}
    {#each [0, 1, 2, 3, 4] as i (i)}<rect class={i === 3 ? 'a-slip' : ''} x={8 + i * 46} y="52" width="62" height="36" rx="18" fill="none" stroke="var(--c-{i === 3 ? 'orange' : i % 2 ? 'pale' : 'cream'})" stroke-width="10" />{/each}
  {:else if of === 'national-curriculum'}
    {#each [0, 1, 2, 3] as i (i)}
      <rect x={24 + i * 40} y={104 - i * 24} width={196 - i * 40} height="24" fill="var(--c-{['deep', 'cream', 'leaf', 'paper'][i]})" />
      <rect x={24 + i * 40} y={104 - i * 24} width="8" height="24" fill="var(--c-ink)" />
    {/each}
    <g class="a-climb"><path d="M34 98L38 78L78 38L90 50L50 90Z" fill="var(--c-orange)" /><path d="M34 98L38 78L50 90Z" fill="var(--c-paper)" /></g>
  {:else if of === 'jkai-3d'}
    <path d="M78 62L92 22L122 10L152 22L164 62L158 112L136 132H108L86 112Z" fill="var(--c-orange)" /><path d="M78 62L92 22L122 10V132H108L86 112Z" fill="var(--c-pale)" />
    <path d="M74 58L84 20L118 2L160 16L170 58L154 34L92 34Z" fill="var(--c-ink)" /><path d="M79 70L90 90L106 96L122 90L138 96L154 90L165 70L160 112L138 134H106L84 112Z" fill="var(--c-ink)" />
    <path d="M86 54H116L110 74H92ZM128 54H158L152 74H134ZM116 58H128" fill="var(--c-paper)" stroke="var(--c-ink)" stroke-width="5" />
    <path class="a-talk" d="M104 104H140L122 118Z" fill="var(--c-paper)" />
  {:else if of === 'airspace'}
    <path d="M0 122L120 92L240 122L120 152Z" fill="var(--c-deep)" />
    {#each [0, 1, 2, 3] as i (i)}<path d="M-10 {86 - i * 9}L250 {22 - i * 9}" stroke="var(--c-pale)" stroke-width="3" />{/each}
    <path d="M120 116C96 84 70 96 44 62S96 34 120 116" fill="none" stroke="var(--c-orange)" stroke-width="6" />
    <circle class="a-fly" r="9" fill="var(--c-paper)" /><rect x="110" y="110" width="20" height="12" fill="var(--c-cream)" />
  {:else if of === 'local-plan-navigator'}
    <path d="M0 0H92L70 58L112 140H0ZM150 0H240V74L176 96Z" fill="color-mix(in srgb, var(--c-deep) 26%, var(--c-pale))" />
    <path d="M14 118C52 118 50 66 88 66S126 100 160 88S186 26 230 24" fill="none" stroke="var(--c-ink)" stroke-width="7" />
    {#each [[62, 82], [128, 86], [192, 48]] as [x, y] (x)}<path d="M{x - 15} {y + 18}V{y - 16}H{x + 15}V{y + 18}" fill="none" stroke="var(--c-paper)" stroke-width="7" />{/each}
    <circle class="a-route" r="9" fill="var(--c-orange)" />
  {:else if of === 'data-standard-designer'}
    <rect x="34" y="18" width="172" height="104" fill="var(--c-paper)" /><rect x="34" y="18" width="172" height="24" fill="var(--c-ink)" />
    <path d="M91.3 18V122M148.6 18V122M34 68.600H206M34 95.300H206" stroke="var(--c-ink)" stroke-width="4" />
    <rect class="a-cell" x="93.5" y="70.7" width="53" height="22.5" fill="var(--c-deep)" />
  {:else if of === 'dfe-data-strategy'}
    {#each [-72, -48, -24, 24, 48, 72] as a (a)}<path d="M-13 -92H13L8 -56H-8Z" transform="translate(120 122) rotate({a})" fill="var(--c-{a % 48 ? 'cream' : 'pale'})" />{/each}
    <path d="M22 126H62V140H22ZM178 126H218V140H178Z" fill="var(--c-cream)" />
    <g class="a-key"><path d="M104 22H136L128 68H112Z" fill="var(--c-orange)" /></g>
  {:else if of === 'policy-red-team'}
    <rect x="76" y="12" width="88" height="116" fill="var(--c-paper)" />
    <path d="M90 32H150M90 50H138M90 110H146" stroke="var(--c-ink)" stroke-width="7" />
    <circle class="a-beat" cx="120" cy="80" r="15" fill="var(--c-rust)" />
    <path d="M10 80H88M76 68L90 80L76 92M230 80H152M164 68L150 80L164 92" fill="none" stroke="var(--c-ink)" stroke-width="7" />
  {:else if of === 'casebook'}
    {@render sheet(56, 44, 'M9 18H49M9 32H42M9 46H49')}{@render sheet(128, 44, 'M9 18H40M9 32H49M9 46H34')}
    <g class="a-lift"><rect x="76" y="20" width="90" height="62" fill="var(--c-orange)" /><path d="M88 40H140M88 56H120" stroke="var(--c-ink)" stroke-width="7" /></g>
  {:else if of === 'linework'}
    <rect x="24" y="14" width="192" height="112" fill="var(--c-paper)" />
    <path d="M42 104C62 28 84 28 92 74S118 122 134 74S170 26 196 44" fill="none" stroke="var(--c-ink)" stroke-width="8" />
    <g class="a-draw"><path d="M0 -14L17 -43L29 -36L12 -7Z" fill="var(--c-petrol)" /><path d="M0 0L0 -14L12 -7Z" fill="var(--c-ink)" /></g>
  {:else if of === 'simple-calculator'}
    <rect x="76" y="8" width="88" height="124" fill="var(--p-text)" /><rect x="86" y="18" width="68" height="24" fill="var(--c-leaf)" />
    {#each Array.from({ length: 12 }, (_, i) => i) as i (i)}<rect class={i % 5 === 2 ? 'a-blink' : ''} style="--i: {i}" x={86 + (i % 4) * 18} y={52 + Math.floor(i / 4) * 24} width="14" height="18" fill="var(--c-{i % 4 === 3 ? 'orange' : 'petrol'})" />{/each}
  {:else}<foreignObject x="80" y="30" width="80" height="80"><Block {family} /></foreignObject>{/if}
</svg>

<style>
  .art { display: block; width: 100%; height: 100%; overflow: hidden; }
  .art * { transform-box: view-box; }
  .a-spin { animation: pa-turn 26s linear infinite; }
  .a-back { animation-duration: 17.3s; animation-direction: reverse; }
  .a-down { animation: pa-down 6s ease-in-out infinite alternate; }
  .a-blink { animation: pa-blink 5.6s steps(1) calc(var(--i) * 0.8s) infinite; }
  .a-lever { animation: pa-lever 7s ease-in-out calc(var(--i) * -1.9s) infinite alternate; }
  .a-grow { transform-origin: 0 140px; animation: pa-grow 6s ease-in-out calc(var(--i) * -0.35s) infinite alternate; }
  .a-hop { animation: pa-hop 5s ease-in-out infinite; }
  .a-beat { transform-origin: 120px 80px; animation: pa-beat 3.2s ease-in-out infinite; }
  .a-fall { animation: pa-fall 4.2s linear calc(var(--i) * -1.3s) infinite; }
  .a-rise { animation: pa-rise 11s ease-in-out infinite alternate; }
  .a-stroll { animation: pa-stroll 9s ease-in-out infinite alternate; }
  .a-slip { transform-origin: 177px 70px; animation: pa-slip 4s ease-in-out infinite; }
  .a-climb { animation: pa-climb 8s steps(4, jump-none) infinite alternate; }
  .a-talk { transform-origin: 122px 104px; animation: pa-talk 1.4s steps(4) infinite alternate; }
  .a-fly { offset-path: path('M120 116C96 84 70 96 44 62S96 34 120 116'); animation: pa-route 11s linear infinite; }
  .a-route { offset-path: path('M14 118C52 118 50 66 88 66S126 100 160 88S186 26 230 24'); animation: pa-route 9s ease-in-out infinite alternate; }
  .a-draw { offset-path: path('M42 104C62 28 84 28 92 74S118 122 134 74S170 26 196 44'); offset-rotate: 0deg; animation: pa-route 8s ease-in-out infinite alternate; }
  .a-cell { animation: pa-cell 7.2s steps(1) infinite; }
  .a-key { animation: pa-key 5s cubic-bezier(0.5, 0, 0.3, 1) infinite; }
  .a-lift { animation: pa-lift 6s ease-in-out infinite; }
  @keyframes pa-talk { from { transform: scaleY(0.25); } to { transform: scaleY(1); } }
  @keyframes pa-turn { to { transform: rotate(1turn); } }
  @keyframes pa-down { to { transform: translateY(100px); } }
  @keyframes pa-blink { 0% { opacity: 0.3; } 14%, to { opacity: 1; } }
  @keyframes pa-lever { from { transform: translateY(-34px); } to { transform: translateY(38px); } }
  @keyframes pa-grow { from { transform: scaleY(0.82); } to { transform: none; } }
  @keyframes pa-hop { 0%, 60%, to { transform: none; } 68% { transform: translate(-10px, -26px); } 76%, 90% { transform: translate(-20px, -10px); } }
  @keyframes pa-beat { 0%, 70%, to { transform: none; } 80% { transform: scale(1.18); } }
  @keyframes pa-fall { 0% { transform: none; } 22% { transform: translate(10px, 38px); } 44% { transform: translate(-8px, 72px); } 66% { transform: translate(9px, 106px); } to { transform: translate(0, 172px); } }
  @keyframes pa-rise { from { transform: translateY(26px); } to { transform: translateY(-8px); } }
  @keyframes pa-stroll { to { transform: translate(52px, 1px); } }
  @keyframes pa-slip { 0%, 60%, to { transform: none; } 70% { transform: rotate(9deg); } 82% { transform: rotate(-5deg); } }
  @keyframes pa-climb { to { transform: translate(120px, -30px); } }
  @keyframes pa-route { from { offset-distance: 0%; } to { offset-distance: 100%; } }
  @keyframes pa-cell { 0% { transform: none; } 25% { transform: translate(57.3px, 0); } 50% { transform: translate(57.3px, 26.7px); } 75% { transform: translate(-57.3px, 26.7px); } }
  @keyframes pa-key { 0%, 12% { transform: translateY(-34px); } 30%, 88% { transform: none; } to { transform: translateY(-34px); } }
  @keyframes pa-lift { 0%, 30%, to { transform: none; } 50%, 80% { transform: translateY(-14px) rotate(-3deg); } }
</style>
