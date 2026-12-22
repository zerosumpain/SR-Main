<script lang="ts">
  // Coding-agent sessions and every tool call they made, as a slow spiral of
  // dots: an arm for each session. The sessions cover all my projects, not
  // only this site: do not say they built it.
  import type { NowBuilt } from '$lib/now/now';
  import { eachWords, full, plural, tally } from '$lib/now/maths';
  import { ARMS, DOTS, spiral } from '$lib/now/spiral';
  import Drawing from './Drawing.svelte';
  import Figure from './Figure.svelte';
  import Key from './Key.svelte';
  import Poster from './Poster.svelte';

  let { built }: { built: NowBuilt | null } = $props();
  const each = $derived(built?.sessions ? Math.round(built.toolCalls / built.sessions) : null);
</script>

<Poster id="agents" ground="ink" label="Agents at work, 28 days to midnight" quiet={built ? null : 'No spiral until the count comes back.'}>
  {#if built}
    <div class="work">
      <div class="words">
        <Figure value={built.sessions} hero />
        <p class="say">coding-agent {plural(built.sessions, 'session')} in 28 days. {#if !built.sessions && !built.toolCalls}A quiet month.{:else}They used tools <b>{full(built.toolCalls)}</b> {plural(built.toolCalls, 'time')}{#if each && built.sessions > 1}, about {full(each)} a session{/if}.{/if}</p>
        <p class="sub">I say what I want, argue about the design and check the result. Agents write the code, test it and release it. <a href="/projects/engine-room">How it works</a></p>
        {#if built.toolCalls}
          <div class="key">
            <Key colour="text" w={6} h={6} round>{eachWords('dot', tally(built.toolCalls, DOTS).per, 'tool call', 'tool calls')}. {eachWords('arm', tally(built.sessions, ARMS).per, 'session', 'sessions')}.</Key>
            <p class="sub">I only publish the totals, so the calls are shared out evenly between the arms. It turns because it looks better turning.</p>
          </div>
        {/if}
      </div>
      <div class="art" data-cut-to data-cut-from data-cut-part="spiral"><Drawing painting={spiral} data={{ sessions: built.sessions, toolCalls: built.toolCalls }} /></div>
    </div>
  {/if}
</Poster>

<style>
  .work { --side: max(660px, calc(100svh - var(--site-nav-height) + 60px)); flex: 1; display: flex; align-items: flex-end; }
  .words { --hero-fit: 34cqi; --hero-max: 21rem; position: relative; z-index: 1; width: 34cqi; display: grid; gap: 18px; }
  .words b { font-weight: 700; }
  .key { display: grid; gap: 6px; padding-top: 14px; border-top: 2px solid var(--p-line); }
  .art { position: absolute; top: 50%; left: 70cqi; width: min(66cqi, var(--side)); aspect-ratio: 1; translate: -50% -50%; }
  @media (max-width: 820px) {
    .work { flex-direction: column; align-items: stretch; gap: 24px; }
    .words { --hero-fit: calc(100cqi - 2 * var(--pad)); --hero-max: 14rem; width: auto; }
    .art { position: relative; top: 0; left: 0; translate: none; width: calc(100cqi + 24px); margin: 0 0 calc(var(--pad) * -1 - 12px) calc(var(--pad) * -1 - 12px); }
  }
</style>
