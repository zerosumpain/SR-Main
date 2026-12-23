<script lang="ts">
  // Closing — the last thing on the wall: what this study is, what it leaves out, and what it
  // leans on. It has no track, so it simply comes up, as the front page's doors do.
  import { REFERENCES } from '../../lib/references';
  import { cog } from '../../lib/gear';
</script>

<footer class="poster foot" data-ground="ink">
  <div class="cols">
    <div>
      <svg class="mark" viewBox="-50 -50 100 100" aria-hidden="true"><path d={cog({ n: 10, r: 34, tooth: 13 }, 0, 14)} fill-rule="evenodd" /></svg>
      <p class="name">The Engine Room</p>
      <p class="sub">How three parts of strangeramblings.com work, explained by the code that runs them.</p>
    </div>
    <div>
      <h2 class="label">A personal project</h2>
      <p class="sub">This is one person’s site, built in personal time. It’s described here because the engineering is worth
        showing, not because it’s a product. There’s nothing to buy and nothing to sign up for.</p>
    </div>
    <div>
      <h2 class="label">Deliberately incomplete</h2>
      <p class="sub">Credentials, keys, personal data, addresses and anything else unsafe to publish are left out by design. Live
        figures are totals only. Names, limits and schedules are read from the running code at each deploy, counts from
        the database every few minutes, and the app’s make-up from its own source.</p>
    </div>
  </div>
  <div class="base facts">
    <details><summary>Technologies and specifications referenced ({REFERENCES.length})</summary>
      <ul>{#each REFERENCES as r (r.url)}<li><a href={r.url} target="_blank" rel="noopener">{r.name}</a> {r.what}</li>{/each}</ul>
    </details>
    <p class="sub">Companion studies: <a href="/projects/policy-engine">The Policy Engine</a> and <a href="/projects/dfe-data-strategy">Keystone</a>. Built with Claude Code.</p>
  </div>
</footer>

<style>
  .foot { padding: clamp(40px, 5vw, 72px) var(--gutter) 32px; border-top: 4px solid var(--p-text); }
  .cols { display: flex; flex-wrap: wrap; gap: 32px clamp(28px, 4cqi, 64px); }
  .cols > div { flex: 1 1 280px; min-width: 0; display: grid; align-content: start; gap: 12px; }
  .mark { width: 56px; height: 56px; fill: var(--c-orange); animation: turn 24s linear infinite; }
  @keyframes turn { to { transform: rotate(360deg); } }
  .name { margin: 0; font-family: var(--font-display); font-weight: var(--font-display-weight); font-size: var(--fs-display-sm); letter-spacing: -0.035em; line-height: 1; text-transform: uppercase; }
  .base { margin-top: 36px; padding-top: 18px; border-top: 2px solid var(--p-line); display: grid; gap: 12px; }
  summary { cursor: pointer; font-family: var(--font-mono); font-size: var(--fs-label); }
  ul { margin: 14px 0 4px; padding: 0; list-style: none; columns: 300px auto; column-gap: 32px; }
  li { break-inside: avoid; padding: 5px 0; font-size: var(--fs-body-sm); line-height: 1.45; color: var(--p-soft); }
  li a { color: var(--p-text); }
</style>
