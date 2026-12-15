<script lang="ts">
  import type { PageData, ActionData } from './$types';
  import { enhance } from '$app/forms';
  import PageWrap from '$lib/components/admin/PageWrap.svelte';
  import PageHeader from '$lib/components/admin/PageHeader.svelte';

  let { data, form }: { data: PageData; form: ActionData } = $props();

  type Cap = PageData['capabilities'][number];
  type Contact = PageData['contacts'][number];

  const listed = $derived(data.contacts.filter((c) => c.tier !== 'unlisted'));
  const seen = $derived(data.contacts.filter((c) => c.tier === 'unlisted'));

  const TIER_HELP: Record<string, string> = {
    trusted: 'Answered in DMs and groups, with the capabilities you tick.',
    guest: 'Answered in DMs and groups: web, news and charts only.',
    unlisted: 'Seen in a group. Answered there at Guest level; DMs ignored.',
    blocked: 'Never answered, anywhere.',
  };
  const ENGAGEMENT_HELP: Record<string, string> = {
    addressed: 'Replies only when @mentioned, replied to, or a trigger word is used.',
    chime_in: 'Also replies unprompted when a quick check judges it clearly useful (at most once per chime-in gap).',
    listen: 'Never replies. Messages are kept as context only.',
  };

  const FOLLOW_HELP: Record<string, string> = {
    anyone: 'After it speaks, it carries on with whoever it was answering, and checks before answering anyone else.',
    speaker: 'After it speaks, it carries on only with the person it was answering.',
    off: 'It never carries on unprompted; address it every time.',
  };

  function capAllowed(cap: Cap, level: string | null): boolean {
    return level === 'trusted' || (level === 'guest' && cap.minLevel === 'guest');
  }

  function when(iso: string | null): string {
    if (!iso) return 'never';
    return new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }

  const KIND_LABEL: Record<string, string> = { person: 'People', joke: 'Running jokes', quote: 'Hall of fame', fact: 'Things to know' };

  const READ_ONLY_HELP =
    'jkai can still look things up, but writes nothing anywhere — no calendar entries, reminders, memories or files — and won\'t offer to.';

  const keep = () => async ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) => {
    await update({ reset: false });
  };
</script>

<svelte:head><title>WhatsApp contacts · Connections</title></svelte:head>

{#snippet capBoxes(on: string[], level: string | null)}
  <fieldset class="capset">
    <legend class="sr-label-tight">Can share</legend>
    {#each data.capabilities as cap}
      {@const allowed = capAllowed(cap, level)}
      <label class="cap" class:off={!allowed} title={allowed ? cap.description : 'Trusted only'}>
        <input type="checkbox" name="cap_{cap.id}" checked={allowed && on.includes(cap.id)} disabled={!allowed} />
        {cap.label}
      </label>
    {/each}
  </fieldset>
{/snippet}

{#snippet contactForm(c: Contact)}
  <form method="POST" action="?/saveContact" use:enhance={keep} class="card">
    <input type="hidden" name="number" value={c.number} />
    <input type="hidden" name="prevTier" value={c.tier} />
    <div class="row">
      <label class="field">
        <span class="sr-label-tight">Alias</span>
        <input class="nm-text-input" name="alias" value={c.alias} placeholder={c.pushName ?? 'Name jkai uses'} maxlength="60" />
      </label>
      <label class="field">
        <span class="sr-label-tight">Tier</span>
        <select class="nm-text-input" name="tier" value={c.tier}>
          <option value="trusted">Trusted</option>
          <option value="guest">Guest</option>
          <option value="unlisted">Unlisted</option>
          <option value="blocked">Blocked</option>
        </select>
      </label>
      <div class="meta">
        <span class="num">+{c.number}</span>
        {#if c.pushName}<span>calls themselves “{c.pushName}”</span>{/if}
        <span>last seen {when(c.lastSeenAt)}{c.lastSeenGroup ? ` in ${c.lastSeenGroup}` : ''}</span>
      </div>
    </div>
    <p class="help">{TIER_HELP[c.tier]} Changing the tier resets the ticks to that tier's defaults.</p>
    {#if c.level}{@render capBoxes(c.on, c.level)}{/if}
    <label class="cap toggle"><input type="checkbox" name="readOnly" checked={c.readOnly} /> Read-only: never add, change or save anything from their chats</label>
    <p class="help">{READ_ONLY_HELP}</p>
    <label class="field wide">
      <span class="sr-label-tight">Never share with them</span>
      <textarea class="nm-text-input" name="neverShare" rows="2" maxlength="2000" placeholder="e.g. Anything about work, or where I am.">{c.neverShare}</textarea>
    </label>
    <label class="field wide">
      <span class="sr-label-tight">Personality with them</span>
      <textarea class="nm-text-input" name="persona" rows="2" maxlength="2000" placeholder="e.g. Warm and chatty; she likes a bit of banter.">{c.persona}</textarea>
    </label>
    <label class="field wide">
      <span class="sr-label-tight">Instructions for their DMs</span>
      <textarea class="nm-text-input" name="instructions" rows="3" maxlength="4000" placeholder="e.g. She is learning Spanish; reply in simple Spanish with English in brackets.">{c.instructions}</textarea>
    </label>
    <div class="fields sr-grid" data-kind="tiles">
      <label class="field">
        <span class="sr-label-tight">Reply length</span>
        <select class="nm-text-input" name="replyLength" value={c.replyLength}>
          <option value="brief">Brief</option>
          <option value="normal">Normal</option>
          <option value="detailed">Detailed</option>
        </select>
      </label>
    </div>
    <div class="actions">
      <button class="nm-save-btn" type="submit">Save</button>
      <button class="row-link danger" type="submit" formaction="?/deleteContact">Remove</button>
    </div>
  </form>
{/snippet}

<PageWrap>
  {#snippet head()}
    <PageHeader
      kicker="Connections · WhatsApp"
      title="Contacts and groups"
      sub="Who jkai answers on WhatsApp, and what it may share with them. Anyone but you gets jkai without your memory, email, notes or files — only the capabilities ticked here."
    />
  {/snippet}

  {#if form && 'error' in form && form.error}
    <p class="banner err">{form.error}</p>
  {:else if form && 'saved' in form && form.saved}
    <p class="banner ok">Saved. The WhatsApp worker picks it up within ten seconds.</p>
  {/if}

  <section class="nm-sec">
    <div class="nm-sec-hd"><span class="sr-label-tight">How sharing works</span></div>
    <ul class="rules">
      <li><strong>You</strong> always get full jkai in your own chat.</li>
      <li><strong>Groups</strong> start switched off, and run on their own engine, entirely apart from jkai: no access to your calendar, email, files, memory, graph or tools, and no MCP. They can search the public web if you leave that on, and nothing else.</li>
      <li><strong>Each group</strong> has its own prompt, tone, memory, agreements and diary, kept with that group and used nowhere else. Forgetting a group deletes all of it.</li>
      <li><strong>Unprompted messages</strong> stay inside the group: reminders of things the group agreed, and the occasional conversation starter, within the weekly limit and quiet hours you set. Never a calendar entry. In the group, "jkai quiet" mutes it for a day and "jkai stop nudging" turns the unprompted messages off.</li>
      <li><strong>Contacts' DMs</strong> run on jkai with only the capabilities ticked on their card below. Never offered to anyone else, whatever is ticked: your email, memory, notes, files, location history, and controlling the house.</li>
    </ul>
    <dl class="caps sr-grid" data-kind="tiles">
      {#each data.capabilities as cap}
        <div><dt>{cap.label}{#if cap.minLevel === 'trusted'} <span class="tag">Trusted</span>{/if}</dt><dd>{cap.description}</dd></div>
      {/each}
    </dl>
  </section>

  <section class="nm-sec">
    <div class="nm-sec-hd"><span class="sr-label-tight">Groups</span></div>
    {#if data.groups.length === 0}
      <p class="help">No groups yet. Add jkai's number to a WhatsApp group and it appears here, switched off, the first time anyone writes there.</p>
    {/if}
    {#each data.groups as g (g.jid)}
      <form method="POST" action="?/saveGroup" use:enhance={keep} class="card" class:disabled={!g.enabled}>
        <input type="hidden" name="jid" value={g.jid} />
        <input type="hidden" name="prevCeiling" value={g.ceiling} />
        <div class="row">
          <div class="grp">
            <strong>{g.name || 'Unnamed group'}</strong>
            <span class="meta">last message {when(g.lastSeenAt)}</span>
          </div>
          <label class="cap toggle"><input type="checkbox" name="enabled" checked={g.enabled} /> jkai active here</label>
        </div>
        <div class="sect">
          <h3 class="sect-hd sr-label-tight">When it speaks</h3>
          <div class="fields sr-grid" data-kind="tiles">
            <label class="field">
              <span class="sr-label-tight">Speaks</span>
              <select class="nm-text-input" name="engagement" value={g.engagement}>
                <option value="addressed">When addressed</option>
                <option value="chime_in">Chime in</option>
                <option value="listen">Listen only</option>
              </select>
            </label>
            <label class="field">
              <span class="sr-label-tight">Trigger words</span>
              <input class="nm-text-input" name="triggers" value={g.triggers} placeholder="jkai" />
            </label>
            <label class="field">
              <span class="sr-label-tight">Follows up with</span>
              <select class="nm-text-input" name="followOn" value={g.followOn}>
                <option value="anyone">Anyone</option>
                <option value="speaker">Only who it answered</option>
                <option value="off">Nobody</option>
              </select>
            </label>
            <label class="field">
              <span class="sr-label-tight">For (minutes)</span>
              <input class="nm-text-input" type="number" name="followOnMinutes" min="0" max="30" value={g.followOnMinutes} />
            </label>
            <label class="field">
              <span class="sr-label-tight">Chime-in gap (min)</span>
              <input class="nm-text-input" type="number" name="chimeCooldownMinutes" min="0" max="240" value={g.chimeCooldownMinutes} />
            </label>
          </div>
          <p class="help">{ENGAGEMENT_HELP[g.engagement]} {FOLLOW_HELP[g.followOn]}</p>
        </div>

        <div class="sect">
          <h3 class="sect-hd sr-label-tight">Voice and tone</h3>
          <div class="fields sr-grid" data-kind="tiles">
            <label class="field">
              <span class="sr-label-tight">Reply length</span>
              <select class="nm-text-input" name="replyLength" value={g.replyLength}>
                <option value="brief">Brief</option>
                <option value="normal">Normal</option>
                <option value="detailed">Detailed</option>
              </select>
            </label>
            <label class="field">
              <span class="sr-label-tight">Humour</span>
              <select class="nm-text-input" name="humour" value={String(g.engine.humour)}>
                <option value="0">Straight</option>
                <option value="1">Light</option>
                <option value="2">Plenty</option>
                <option value="3">Unhinged</option>
              </select>
            </label>
            <label class="field">
              <span class="sr-label-tight">Spice</span>
              <select class="nm-text-input" name="spice" value={g.engine.spice}>
                <option value="clean">Clean</option>
                <option value="cheeky">Cheeky</option>
                <option value="adult">Adult</option>
              </select>
            </label>
            <label class="field">
              <span class="sr-label-tight">Emoji</span>
              <select class="nm-text-input" name="emoji" value={g.engine.emoji}>
                <option value="none">None</option>
                <option value="some">Some</option>
                <option value="lots">Lots</option>
              </select>
            </label>
            <label class="field">
              <span class="sr-label-tight">Language</span>
              <input class="nm-text-input" name="language" maxlength="60" value={g.engine.language} placeholder="Whatever they write in" />
            </label>
          </div>
          <label class="field wide">
            <span class="sr-label-tight">Personality</span>
            <textarea class="nm-text-input" name="persona" rows="2" maxlength="2000" placeholder="e.g. Dry, quick and a bit cheeky. Join in the jokes.">{g.persona}</textarea>
          </label>
          <label class="field wide">
            <span class="sr-label-tight">Roast rules</span>
            <textarea class="nm-text-input" name="roast" rows="2" maxlength="1000" placeholder="e.g. Everyone is fair game except about family. Keep it affectionate.">{g.engine.roast}</textarea>
          </label>
          <label class="field wide">
            <span class="sr-label-tight">Instructions for this group</span>
            <textarea class="nm-text-input" name="instructions" rows="4" maxlength="4000" placeholder="e.g. This is my running club. Help plan routes and times, keep track of who is coming, and never lecture anyone about pace.">{g.instructions}</textarea>
          </label>
          <details class="base">
            <summary class="sr-label-tight">Base prompt for this group{g.engine.basePrompt ? ' (custom)' : ' (default)'}</summary>
            <label class="field wide">
              <span class="help">Who jkai is in this group. Leave empty for the default shown. The ground rules below always apply.</span>
              <textarea class="nm-text-input mono" name="basePrompt" rows="6" maxlength="8000" placeholder={data.engineDefaultPrompt}>{g.engine.basePrompt}</textarea>
            </label>
            <pre class="rules-text">{data.groundRules}</pre>
          </details>
        </div>

        <div class="sect">
          <h3 class="sect-hd sr-label-tight">What it does</h3>
          <div class="feats sr-grid" data-kind="tiles">
            {#each data.engineFeatures as f (f.id)}
              <label class="cap" title={f.description}>
                <input type="checkbox" name="feat_{f.id}" checked={!g.engine.featuresOff.includes(f.id)} />
                {f.label}
              </label>
            {/each}
          </div>
          <div class="fields sr-grid" data-kind="tiles">
            <label class="field">
              <span class="sr-label-tight">Unprompted a week</span>
              <input class="nm-text-input" type="number" name="unpromptedPerWeek" min="0" max="14" value={g.engine.unpromptedPerWeek} />
            </label>
            <label class="field">
              <span class="sr-label-tight">Quiet from (hour)</span>
              <input class="nm-text-input" type="number" name="quietStart" min="0" max="23" value={g.engine.quietStart} />
            </label>
            <label class="field">
              <span class="sr-label-tight">Quiet until (hour)</span>
              <input class="nm-text-input" type="number" name="quietEnd" min="0" max="23" value={g.engine.quietEnd} />
            </label>
          </div>
          <label class="cap toggle"><input type="checkbox" name="nudges" checked={g.engine.nudges} /> Remind the group of things it agreed (a week before, if details are open, and on the day)</label>
          <p class="help">Conversation starters, awards and recaps share the weekly limit; reminders don't. Nothing unprompted in quiet hours (UK time), and it backs off when ignored.{g.engine.mutedUntil && new Date(g.engine.mutedUntil) > new Date() ? ` Muted in the group until ${when(g.engine.mutedUntil)}.` : ''}</p>
          <label class="field wide">
            <span class="sr-label-tight">Never mention in this group</span>
            <textarea class="nm-text-input" name="neverShare" rows="2" maxlength="2000" placeholder="e.g. Nothing about the kids' schools.">{g.neverShare}</textarea>
          </label>
          <label class="cap toggle"><input type="checkbox" name="memory" checked={g.memory} /> Remember this group: notes, agreements and a diary</label>
          <label class="cap toggle"><input type="checkbox" name="readOnly" checked={g.readOnly} /> Read-only: no notes, agreements or diary, and nothing unprompted (the recent chat is still kept so it can follow along)</label>
          {#if g.engine.unpromptedPaused}
            <label class="cap toggle"><input type="checkbox" name="unpromptedPaused" checked /> Paused by the group ("jkai stop nudging"): nothing unprompted. Untick to resume.</label>
          {/if}
          <input type="hidden" name="ceiling" value={g.ceiling} />
        </div>
        <div class="actions">
          <button class="nm-save-btn" type="submit">Save</button>
          <button class="row-link danger" type="submit" formaction="?/deleteGroup">Forget</button>
        </div>
      </form>
      <div class="card mem" class:disabled={!g.memory || g.readOnly}>
        <span class="sr-label-tight">What jkai remembers in {g.name || 'this group'}</span>
        <p class="help">Kept with this group and used only here. {g.messageCount} messages in its transcript.{g.memory && !g.readOnly ? '' : ' Memory is off: nothing new is kept and none of this is used.'}</p>

        <h4 class="sub sr-label-tight">Notes</h4>
        {#if g.memories.length}
          {#each data.noteKinds as kind (kind)}
            {@const notes = g.memories.filter((m) => m.kind === kind)}
            {#if notes.length}
              <p class="kind sr-label-tight">{KIND_LABEL[kind] ?? kind}</p>
              <ul class="memlist">
                {#each notes as m (m.id)}
                  <li>
                    <span>{#if m.subject}<strong>{m.subject}:</strong> {/if}{m.content}</span>
                    {#if m.source === 'owner'}<span class="tag">yours</span>{/if}
                    {#if m.pinned}<span class="tag">pinned</span>{/if}
                    <form method="POST" action="?/pinMemory" use:enhance={keep} class="inline">
                      <input type="hidden" name="jid" value={g.jid} />
                      <input type="hidden" name="id" value={m.id} />
                      <input type="hidden" name="pinned" value={m.pinned ? 'false' : 'true'} />
                      <button class="row-link" type="submit">{m.pinned ? 'Unpin' : 'Pin'}</button>
                    </form>
                    <form method="POST" action="?/deleteMemory" use:enhance={keep} class="inline">
                      <input type="hidden" name="jid" value={g.jid} />
                      <button class="row-link danger" type="submit" name="id" value={m.id}>Delete</button>
                    </form>
                  </li>
                {/each}
              </ul>
            {/if}
          {/each}
        {:else}
          <p class="help">Nothing yet.</p>
        {/if}
        <form method="POST" action="?/addMemory" use:enhance class="fields sr-grid" data-kind="tiles">
          <input type="hidden" name="jid" value={g.jid} />
          <label class="field">
            <span class="sr-label-tight">Kind</span>
            <select class="nm-text-input" name="kind">
              {#each data.noteKinds as kind (kind)}<option value={kind}>{KIND_LABEL[kind] ?? kind}</option>{/each}
            </select>
          </label>
          <label class="field">
            <span class="sr-label-tight">About (people)</span>
            <input class="nm-text-input" name="subject" maxlength="60" placeholder="Name" />
          </label>
          <label class="field">
            <span class="sr-label-tight">Note</span>
            <input class="nm-text-input" name="content" maxlength="300" placeholder="e.g. Never let Sam pick the pub." />
          </label>
          <div class="field end"><button class="nm-save-btn" type="submit">Remember</button></div>
        </form>

        <h4 class="sub sr-label-tight">Agreements</h4>
        {#if g.agreements.length}
          <ul class="memlist">
            {#each g.agreements as a (a.id)}
              <li class:done={a.status === 'done' || a.status === 'dropped'}>
                <span>
                  <strong>{a.what}</strong>{a.who.length ? ` (${a.who.join(', ')})` : ''}{a.dueAt ? ` · ${when(a.dueAt)}` : ''}{a.place ? ` · ${a.place}` : ''}{a.open ? ` · still to decide: ${a.open}` : ''}{a.nudges ? ` · reminded ${a.nudges}×` : ''}
                </span>
                <form method="POST" action="?/setAgreementStatus" use:enhance={keep} class="inline">
                  <input type="hidden" name="jid" value={g.jid} />
                  <input type="hidden" name="id" value={a.id} />
                  <select class="nm-text-input small" name="status" value={a.status} onchange={(e) => (e.currentTarget as HTMLSelectElement).form?.requestSubmit()}>
                    {#each data.agreementStatuses as st (st)}<option value={st}>{st}</option>{/each}
                  </select>
                </form>
                <form method="POST" action="?/deleteAgreement" use:enhance={keep} class="inline">
                  <input type="hidden" name="jid" value={g.jid} />
                  <button class="row-link danger" type="submit" name="id" value={a.id}>Delete</button>
                </form>
              </li>
            {/each}
          </ul>
        {:else}
          <p class="help">None yet. Plans the group makes are picked up from the conversation.</p>
        {/if}
        <form method="POST" action="?/addAgreement" use:enhance class="fields sr-grid" data-kind="tiles">
          <input type="hidden" name="jid" value={g.jid} />
          <label class="field">
            <span class="sr-label-tight">What</span>
            <input class="nm-text-input" name="what" maxlength="200" placeholder="e.g. Drinks" />
          </label>
          <label class="field">
            <span class="sr-label-tight">Who</span>
            <input class="nm-text-input" name="who" placeholder="Names, comma-separated" />
          </label>
          <label class="field">
            <span class="sr-label-tight">When (UK)</span>
            <input class="nm-text-input" type="datetime-local" name="due" />
          </label>
          <label class="field">
            <span class="sr-label-tight">Still to decide</span>
            <input class="nm-text-input" name="open" maxlength="200" placeholder="e.g. venue" />
          </label>
          <div class="field end"><button class="nm-save-btn" type="submit">Add</button></div>
        </form>

        <h4 class="sub sr-label-tight">Diary</h4>
        {#if g.episodes.length}
          <ul class="diary">
            {#each g.episodes as e (e.id)}
              <li>
                <div class="diary-hd">
                  <span class="meta">{when(e.startedAt)} – {when(e.endedAt)} · {e.messageCount} messages{e.mood ? ` · ${e.mood}` : ''}</span>
                  <form method="POST" action="?/deleteEpisode" use:enhance={keep} class="inline">
                    <input type="hidden" name="jid" value={g.jid} />
                    <button class="row-link danger" type="submit" name="id" value={e.id}>Delete</button>
                  </form>
                </div>
                <p>{e.summary}</p>
                {#if e.topics.length}<p class="meta">{e.topics.join(' · ')}</p>{/if}
                {#each e.highlights as hl}<p class="hl">“{hl}”</p>{/each}
              </li>
            {/each}
          </ul>
        {:else}
          <p class="help">Written after each lull in the conversation (45 minutes quiet).</p>
        {/if}
        {#if g.memories.length}
          <form method="POST" action="?/clearMemories" use:enhance class="actions">
            <input type="hidden" name="jid" value={g.jid} />
            <button class="row-link danger" type="submit">Clear all notes</button>
          </form>
        {/if}
      </div>
    {/each}
  </section>

  <section class="nm-sec">
    <div class="nm-sec-hd"><span class="sr-label-tight">Contacts</span></div>
    {#each listed as c (c.number)}
      {@render contactForm(c)}
    {/each}
    <form method="POST" action="?/saveContact" use:enhance={keep} class="card add">
      <input type="hidden" name="prevTier" value="" />
      <div class="row">
        <label class="field">
          <span class="sr-label-tight">Number</span>
          <input class="nm-text-input" name="number" placeholder="447700900123" inputmode="tel" required />
        </label>
        <label class="field">
          <span class="sr-label-tight">Alias</span>
          <input class="nm-text-input" name="alias" maxlength="60" />
        </label>
        <label class="field">
          <span class="sr-label-tight">Tier</span>
          <select class="nm-text-input" name="tier">
            <option value="guest">Guest</option>
            <option value="trusted">Trusted</option>
            <option value="blocked">Blocked</option>
          </select>
        </label>
        <input type="hidden" name="neverShare" value="" />
        <button class="nm-save-btn" type="submit">Add contact</button>
      </div>
    </form>
  </section>

  {#if seen.length}
    <section class="nm-sec">
      <div class="nm-sec-hd"><span class="sr-label-tight">Seen in groups ({seen.length})</span></div>
      <p class="help">People who wrote in a group jkai is in. They get Guest answers in enabled groups. Give them an alias and a tier, or block them.</p>
      {#each seen as c (c.number)}
        {@render contactForm(c)}
      {/each}
    </section>
  {/if}
</PageWrap>

<style>
  .banner { margin: 0 0 1rem; padding: 0.6rem 0.8rem; border: 1px solid var(--line); font-size: var(--fs-body-sm); }
  .banner.ok { border-color: var(--success); color: var(--success); }
  .banner.err { border-color: var(--error); color: var(--error); }
  .rules { margin: 0.5rem 0 1rem; padding-left: 1.1rem; font-size: var(--fs-body-sm); line-height: 1.6; color: var(--text-secondary); }
  .caps { --layout-tile-min: 16rem; gap: 0.6rem 1.25rem; margin: 0; }
  .caps dt { font-weight: 600; font-size: var(--fs-body-sm); }
  .caps dd { margin: 0.1rem 0 0; font-size: var(--fs-body-sm); color: var(--text-secondary); }
  .tag { font-family: var(--font-mono); font-size: var(--fs-label); color: var(--accent-ink); border: 1px solid var(--accent-ink); padding: 0 0.3rem; border-radius: 2px; font-weight: 400; }
  .card { border: 1px solid var(--line); padding: 0.9rem 1rem; margin-top: 0.9rem; display: flex; flex-direction: column; gap: 0.6rem; }
  .card.disabled { opacity: 0.75; }
  .row { display: flex; flex-wrap: wrap; gap: 0.75rem 1rem; align-items: flex-end; }
  .field { display: flex; flex-direction: column; gap: 0.25rem; min-width: 11rem; }
  .field.wide { width: 100%; }
  .field textarea { width: 100%; resize: vertical; }
  .meta { display: flex; flex-direction: column; gap: 0.1rem; font-family: var(--font-mono); font-size: var(--fs-label); color: var(--text-muted); }
  .num { color: var(--text-secondary); }
  .grp { display: flex; flex-direction: column; gap: 0.15rem; margin-right: auto; }
  .help { margin: 0; font-size: var(--fs-body-sm); color: var(--text-secondary); }
  .capset { border: 0; padding: 0; margin: 0; display: flex; flex-wrap: wrap; gap: 0.4rem 1rem; }
  .capset legend { margin-bottom: 0.3rem; }
  .cap { display: inline-flex; align-items: center; gap: 0.35rem; font-size: var(--fs-body-sm); }
  .cap.off { color: var(--text-ghost); }
  .toggle { font-weight: 600; }
  .actions { display: flex; gap: 1rem; align-items: center; }
  .card.mem { margin-top: 0.5rem; }
  .sub { margin: 0.75rem 0 0; }
  .kind { margin: 0.4rem 0 0; color: var(--text-secondary); }
  .inline { display: inline; }
  .memlist li.done span { color: var(--text-secondary); text-decoration: line-through; }
  .diary { list-style: none; margin: 0.4rem 0 0; padding: 0; display: flex; flex-direction: column; gap: 0.6rem; }
  .diary li { border-left: 2px solid var(--line); padding-left: 0.6rem; }
  .diary p { margin: 0.2rem 0 0; font-size: var(--fs-body-sm); }
  .diary .hl { font-style: italic; color: var(--text-secondary); }
  .diary-hd { display: flex; justify-content: space-between; align-items: baseline; gap: 0.5rem; }
  .feats { --layout-tile-min: 11rem; gap: 0.3rem 1rem; }
  .field.end { justify-content: flex-end; }
  details.base summary { cursor: pointer; }
  .rules-text { white-space: pre-wrap; font-size: var(--fs-body-sm); color: var(--text-secondary); margin: 0.5rem 0 0; }
  .mono { font-family: var(--font-mono); }
  .small { width: auto; }
  .memlist { margin: 0; padding-left: 1.1rem; display: flex; flex-direction: column; gap: 0.3rem; font-size: var(--fs-body-sm); }
  .memlist li span:first-child { margin-right: 0.5rem; }
  .field.grow { flex: 1; }
  .sect { border-top: 1px solid var(--line); padding-top: 0.75rem; display: flex; flex-direction: column; gap: 0.6rem; }
  .sect-hd { margin: 0; }
  .fields { --layout-tile-min: 11rem; gap: 0.75rem 1rem; align-items: end; }
  .fields .field { min-width: 0; }
  .field :is(input, select) { width: 100%; box-sizing: border-box; }
</style>
