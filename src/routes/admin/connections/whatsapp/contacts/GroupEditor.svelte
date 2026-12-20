<script lang="ts">
  // One group's settings, in five tabs. Overview / Voice / Behaviour, the
  // memory weighting and Safety are one form (hidden panels still submit), so a
  // single Save writes all of it; the memory lists have their own small forms
  // and sit outside it.
  import type { PageData } from './$types';
  import { enhance } from '$app/forms';
  import { untrack } from 'svelte';
  import Segmented from '$lib/components/whatsapp-contacts/Segmented.svelte';
  import GroupMemory from './GroupMemory.svelte';
  import NeedVoices from './NeedVoices.svelte';
  import MemoryTuning from './MemoryTuning.svelte';
  import GroupSafety from './GroupSafety.svelte';
  import GroupPrompts from './GroupPrompts.svelte';
  import { composeTurn, previewReply } from '$lib/integrations/whatsapp/group/compose';
  import {
    EMOJI,
    ENGAGEMENT,
    EXAMPLES,
    FOLLOW_ON,
    HUMOUR,
    LENGTH,
    THINKING,
    PRESETS,
    SPICE,
    applyPreset,
    describe,
    groupCommands,
    hour,
    setupSteps,
    type GroupDraft,
  } from '$lib/components/whatsapp-contacts/group-guide';

  type Group = PageData['groups'][number];
  type Tab = 'overview' | 'voice' | 'behaviour' | 'memory' | 'prompts' | 'safety';

  let {
    group,
    features,
    defaultPrompt,
    noteKinds,
    agreementStatuses,
    needs,
    guardReasons,
    dirty = $bindable(false),
  }: {
    group: Group;
    features: PageData['engineFeatures'];
    defaultPrompt: string;
    noteKinds: PageData['noteKinds'];
    agreementStatuses: PageData['agreementStatuses'];
    needs: PageData['needs'];
    guardReasons: PageData['guardReasons'];
    dirty?: boolean;
  } = $props();

  function draftOf(g: Group): GroupDraft {
    return {
      enabled: g.enabled,
      engagement: g.engagement as GroupDraft['engagement'],
      triggers: g.triggers,
      followOn: g.followOn as GroupDraft['followOn'],
      followOnMinutes: g.followOnMinutes,
      chimeCooldownMinutes: g.chimeCooldownMinutes,
      replyLength: g.replyLength as GroupDraft['replyLength'],
      humour: g.engine.humour,
      spice: g.engine.spice as GroupDraft['spice'],
      emoji: g.engine.emoji as GroupDraft['emoji'],
      language: g.engine.language,
      persona: g.persona ?? '',
      roast: g.engine.roast,
      instructions: g.instructions ?? '',
      basePrompt: g.engine.basePrompt,
      featuresOn: Object.fromEntries(features.map((f) => [f.id, !g.engine.featuresOff.includes(f.id)])),
      unpromptedPerWeek: g.engine.unpromptedPerWeek,
      quietStart: g.engine.quietStart,
      quietEnd: g.engine.quietEnd,
      nudges: g.engine.nudges,
      neverShare: g.neverShare ?? '',
      memory: g.memory,
      readOnly: g.readOnly,
      unpromptedPaused: g.engine.unpromptedPaused,
      // A copy: the draft is edited in place, the page data must not be.
      tuning: JSON.parse(JSON.stringify(g.tuning)),
    };
  }

  let d = $state<GroupDraft>(untrack(() => draftOf(group)));
  let savedAs = $state(untrack(() => JSON.stringify(draftOf(group))));
  let tab = $state<Tab>('overview');
  let status = $state<'idle' | 'saving' | 'saved' | 'error'>('idle');
  let presetNote = $state('');

  const isDirty = $derived(JSON.stringify(d) !== savedAs);
  $effect(() => {
    dirty = isDirty;
  });

  const featureLabels = $derived(Object.fromEntries(features.map((f) => [f.id, f.label])));
  const summary = $derived(describe(d, featureLabels));
  const steps = $derived(setupSteps(d, { notes: group.memories.length, messages: group.messageCount }));
  const essentials = $derived(steps.filter((s) => !s.optional));
  const doneCount = $derived(steps.filter((s) => s.done).length);
  const commands = $derived(groupCommands(d.triggers));
  const muted = $derived(!!group.engine.mutedUntil && new Date(group.engine.mutedUntil) > new Date());
  const openAgreements = $derived(group.agreements.filter((a) => a.status === 'open' || a.status === 'settled').length);
  const SPEAKING_FIRST = ['superlatives', 'onthisday', 'hooks', 'awards', 'recaps', 'starters'];
  const unpromptedFeatures = $derived(features.filter((f) => SPEAKING_FIRST.includes(f.id)));
  const otherFeatures = $derived(features.filter((f) => !SPEAKING_FIRST.includes(f.id)));
  const interestList = $derived(d.tuning.interests.split('\n').map((t) => t.trim()).filter(Boolean));
  // Interests worth offering: topics the diary keeps coming back to, not already listed or closed.
  const interestSuggestions = $derived.by(() => {
    const have = new Set([...interestList, ...d.tuning.finishedTopics.split('\n')].map((t) => t.trim().toLowerCase()).filter(Boolean));
    const n = new Map<string, number>();
    for (const e of group.episodes) for (const t of e.topics) n.set(t.trim(), (n.get(t.trim()) ?? 0) + 1);
    return [...n.entries()]
      .filter(([t, c]) => c >= 2 && t.length >= 2 && t.length <= 80 && !have.has(t.toLowerCase()))
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([t]) => t);
  });
  function addInterest(t: string) {
    d.tuning.interests = [...interestList, t].join('\n');
  }
  const HOURS = Array.from({ length: 24 }, (_, h) => h);

  // The next reply, as the engine would build it from this draft (unsaved changes included).
  const memoryOff = $derived(!d.memory || d.readOnly);
  // Topics worth offering as "finished": live plans and the latest diary topics, not yet closed.
  const finishSuggestions = $derived.by(() => {
    const closed = new Set(d.tuning.finishedTopics.split('\n').map((t) => t.trim().toLowerCase()).filter(Boolean));
    const plans = group.agreements.filter((a) => a.status === 'open' || a.status === 'settled').map((a) => a.what);
    const topics = [...group.episodes].sort((a, b) => b.endedAt.localeCompare(a.endedAt)).slice(0, 4).flatMap((e) => e.topics);
    return [...new Set([...plans, ...topics].map((t) => t.trim()).filter((t) => t.length >= 2 && t.length <= 80))]
      .filter((t) => !closed.has(t.toLowerCase()))
      .slice(0, 10);
  });

  const live = $derived.by(() => {
    const rows = group.recent.map((r) => ({ ...r, createdAt: new Date(r.createdAt) })).slice(-d.tuning.historyRows);
    const c = composeTurn({
      group: {
        name: group.name,
        engine: {
          basePrompt: d.basePrompt,
          humour: d.humour,
          spice: d.spice,
          roast: d.roast,
          emoji: d.emoji,
          language: d.language,
          featuresOff: features.filter((f) => !d.featuresOn[f.id]).map((f) => f.id),
        },
        tuning: d.tuning,
        persona: d.persona,
        instructions: d.instructions,
        neverShare: d.neverShare,
        replyLength: d.replyLength,
        readOnly: d.readOnly,
        memory: d.memory,
      },
      rows,
      sources: {
        notes: group.memories.map((m) => ({ id: m.id, kind: m.kind, subject: m.subject ?? '', content: m.content, pinned: m.pinned, createdAt: new Date(m.createdAt) })),
        agreements: group.agreements
          .filter((a) => a.status === 'open' || a.status === 'settled')
          .map((a) => ({ what: a.what, who: a.who, dueAt: a.dueAt ? new Date(a.dueAt) : null, place: a.place, open: a.open, status: a.status })),
        episodes: group.episodes.map((e) => ({ id: e.id, endedAt: new Date(e.endedAt), summary: e.summary, topics: e.topics })),
      },
      now: new Date(),
    });
    const speaker = [...rows].reverse().find((r) => r.role === 'member')?.speaker || 'someone';
    return { recall: c.recall, preview: previewReply(c, rows, speaker) };
  });

  // How it has been replying lately, from its own log.
  const safetyFailed = $derived(group.safety.filter((c) => c.ok === false).length);
  const safetyPassed = $derived(group.safety.filter((c) => c.ok === true).length);
  const needCounts = $derived.by(() => {
    const out = new Map<string, number>();
    for (const r of group.log) if (r.kind !== 'blocked' && r.meta?.need) out.set(r.meta.need, (out.get(r.meta.need) ?? 0) + 1);
    return needs.filter((n) => out.has(n.id)).map((n) => ({ label: n.label, n: out.get(n.id)! }));
  });
  const avgNotes = $derived.by(() => {
    const m = group.log.map((r) => r.meta?.memory).filter((x): x is NonNullable<typeof x> => !!x);
    return m.length ? Math.round(m.reduce((a, x) => a + x.notesUsed, 0) / m.length) : null;
  });
  const refusedCount = $derived(group.log.filter((r) => r.kind === 'blocked').length);

  function when(iso: string | null): string {
    if (!iso) return 'never';
    return new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }

  function usePreset(id: string) {
    const p = PRESETS.find((x) => x.id === id);
    if (!p) return;
    d = applyPreset(d, p, features.map((f) => f.id));
    presetNote = `“${p.label}” applied. Look over Voice and Behaviour, then save.`;
  }

  function insert(field: 'persona' | 'roast' | 'instructions' | 'neverShare', text: string) {
    const cur = d[field].trim();
    d[field] = cur ? `${cur}${field === 'neverShare' ? '\n' : ' '}${text}` : text;
  }

  function discard() {
    d = draftOf(group);
    savedAs = JSON.stringify(d);
    presetNote = '';
    status = 'idle';
  }

  const onSave = () => {
    const snap = JSON.stringify(d);
    status = 'saving';
    return async ({ result, update }: { result: { type: string }; update: (o?: { reset?: boolean }) => Promise<void> }) => {
      await update({ reset: false });
      if (result.type === 'success') {
        savedAs = snap;
        status = 'saved';
        presetNote = '';
      } else status = 'error';
    };
  };
  const keep = () => async ({ update }: { update: (o?: { reset?: boolean }) => Promise<void> }) => {
    await update({ reset: false });
  };

  const TABS: { id: Tab; label: string }[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'voice', label: 'Voice' },
    { id: 'behaviour', label: 'Behaviour' },
    { id: 'memory', label: 'Memory' },
    { id: 'prompts', label: 'Prompts' },
    { id: 'safety', label: 'Safety' },
  ];
  const tabCount = (id: Tab) =>
    id === 'memory'
      ? group.memories.length + group.agreements.length + group.episodes.length
      : id === 'prompts'
        ? Object.keys(d.tuning.prompts).length + (d.basePrompt.trim() ? 1 : 0) || null
        : null;
</script>

{#snippet examples(field: 'persona' | 'roast' | 'instructions' | 'neverShare')}
  <div class="ex">
    <span class="ex-hd">Try</span>
    {#each EXAMPLES[field] as e (e)}
      <button type="button" class="ex-chip" onclick={() => insert(field, e)} title="Add this">{e}</button>
    {/each}
  </div>
{/snippet}

<div class="ed">
  <header class="ed-hd">
    <div class="ed-title">
      <h2>{group.name || 'Unnamed group'}</h2>
      <p class="meta">
        Last message {when(group.lastSeenAt)} · {group.messageCount} in its transcript{openAgreements ? ` · ${openAgreements} plan${openAgreements === 1 ? '' : 's'} on the go` : ''}
      </p>
    </div>
    <label class="power" class:on={d.enabled}>
      <input type="checkbox" form="grp-form" name="enabled" bind:checked={d.enabled} />
      <span class="power-track" aria-hidden="true"><span class="power-knob"></span></span>
      <span class="power-label">{d.enabled ? 'jkai is on here' : 'jkai is off here'}</span>
    </label>
  </header>

  {#if muted || d.unpromptedPaused}
    <div class="notice">
      {#if muted}
        <span>Someone in the group muted jkai until {when(group.engine.mutedUntil)}. It only answers direct mentions until then.</span>
        <form method="POST" action="?/unmuteGroup" use:enhance={keep}>
          <input type="hidden" name="jid" value={group.jid} />
          <button class="row-link" type="submit">Unmute now</button>
        </form>
      {/if}
      {#if d.unpromptedPaused}
        <span>The group paused unprompted messages (“stop nudging”).</span>
        <button type="button" class="row-link" onclick={() => (d.unpromptedPaused = false)}>Resume them</button>
      {/if}
    </div>
  {/if}

  <div class="nm-tabs" role="tablist">
    {#each TABS as t (t.id)}
      <button type="button" class="nm-tab" class:active={tab === t.id} role="tab" aria-selected={tab === t.id} onclick={() => (tab = t.id)}>
        {t.label}{#if tabCount(t.id)}<span class="nm-tab-count">{tabCount(t.id)}</span>{/if}
        {#if t.id === 'overview' && essentials.some((s) => !s.done)}<span class="dot" aria-label="needs attention"></span>{/if}
        {#if t.id === 'safety' && safetyFailed}<span class="dot bad" aria-label="a check fails"></span>{/if}
      </button>
    {/each}
  </div>

  <form id="grp-form" method="POST" action="?/saveGroup" use:enhance={onSave}>
    <input type="hidden" name="jid" value={group.jid} />
    <input type="hidden" name="prevCeiling" value={group.ceiling} />
    <input type="hidden" name="ceiling" value={group.ceiling} />
    <input type="hidden" name="unpromptedPaused" value={d.unpromptedPaused ? 'on' : ''} />
    <input type="hidden" name="tuning" value={JSON.stringify(d.tuning)} />

    <!-- ------------------------------------------------------- overview -->
    <div class="panel" role="tabpanel" hidden={tab !== 'overview'}>
      <section class="block">
        <h3 class="sr-label-tight">How jkai behaves here</h3>
        <ul class="summary">
          {#each summary as line (line)}<li>{line}</li>{/each}
        </ul>
      </section>

      <section class="glance sr-grid" data-kind="tiles" style="--layout-tile-min: 11rem">
        <button type="button" class="tile" class:bad={safetyFailed > 0} onclick={() => (tab = 'safety')}>
          <span class="sr-label-tight">Safety</span>
          <b>{safetyPassed}<small> of {group.safety.length}</small></b>
          <span>{safetyFailed ? `${safetyFailed} check${safetyFailed === 1 ? '' : 's'} failing` : 'checks pass'}{refusedCount ? ` · ${refusedCount} stopped` : ''}</span>
        </button>
        <button type="button" class="tile" onclick={() => (tab = 'memory')}>
          <span class="sr-label-tight">Memory per reply</span>
          <b>{memoryOff ? 'off' : (live.recall?.counts.notesUsed ?? 0)}{#if !memoryOff}<small> of {group.memories.length} notes</small>{/if}</b>
          <span>{memoryOff ? 'reads the chat alone' : `${d.tuning.memoryWeight} weight${avgNotes !== null ? ` · lately ${avgNotes}` : ''}`}</span>
        </button>
        <button type="button" class="tile" onclick={() => (tab = 'voice')}>
          <span class="sr-label-tight">Voice lately</span>
          {#if needCounts.length}
            <b>{needCounts.reduce((a, b) => (b.n > a.n ? b : a)).label}</b>
            <span>{needCounts.map((x) => `${x.label.toLowerCase()} ${x.n}`).join(' · ')}</span>
          {:else}
            <b>{d.tuning.adaptive ? 'Adapts' : 'Fixed'}</b>
            <span>{d.tuning.adaptive ? 'no replies logged yet' : 'one voice for everything'}</span>
          {/if}
        </button>
      </section>

      <section class="block">
        <div class="block-hd">
          <h3 class="sr-label-tight">Getting the most from it</h3>
          <span class="meta">{doneCount} of {steps.length} done</span>
        </div>
        <div class="progress" aria-hidden="true"><span style="width: {(doneCount / steps.length) * 100}%"></span></div>
        <ol class="steps">
          {#each steps as s (s.id)}
            <li class:done={s.done}>
              <span class="tick" aria-hidden="true">{#if s.done}<svg viewBox="0 0 16 16"><path d="M3 8.5l3 3 7-7" /></svg>{/if}</span>
              <div class="step-body">
                <strong>{s.label}</strong>{#if s.optional}<span class="opt">optional</span>{/if}
                {#if !s.done}<p>{s.help}</p>{/if}
              </div>
              {#if !s.done}
                {#if s.id === 'on'}
                  <button type="button" class="row-link" onclick={() => (d.enabled = true)}>Switch on</button>
                {:else}
                  <button type="button" class="row-link" onclick={() => (tab = s.tab)}>Set up</button>
                {/if}
              {/if}
            </li>
          {/each}
        </ol>
      </section>

      <section class="block">
        <h3 class="sr-label-tight">Start from a style</h3>
        <p class="help">Sets tone and behaviour in one go. Words you have already written are kept; empty boxes get an example to edit.</p>
        <div class="presets sr-grid" data-kind="tiles" style="--layout-tile-min: 12rem">
          {#each PRESETS as p (p.id)}
            <button type="button" class="preset" onclick={() => usePreset(p.id)}>
              <strong>{p.label}</strong>
              <span>{p.blurb}</span>
            </button>
          {/each}
        </div>
        {#if presetNote}<p class="note-ok">{presetNote}</p>{/if}
      </section>

      <section class="block">
        <h3 class="sr-label-tight">What the group can say</h3>
        <dl class="cmds sr-grid" data-kind="tiles" style="--layout-tile-min: 15rem">
          {#each commands as c (c.say)}
            <div><dt>“{c.say}”</dt><dd>{c.does}</dd></div>
          {/each}
        </dl>
        <p class="help">Commands only ever make jkai quieter than you set it here.</p>
      </section>
    </div>

    <!-- ---------------------------------------------------------- voice -->
    <div class="panel" role="tabpanel" hidden={tab !== 'voice'}>
      <section class="block">
        <h3 class="sr-label-tight">Tone</h3>
        <div class="grid2 sr-grid" data-kind="tiles" style="--layout-tile-min: 22rem">
          <Segmented name="humour" label="Humour" options={HUMOUR} bind:value={() => String(d.humour), (v) => (d.humour = Number(v))} />
          <Segmented name="spice" label="Spice" options={SPICE} bind:value={d.spice} />
          <Segmented name="emoji" label="Emoji" options={EMOJI} bind:value={d.emoji} />
          <Segmented name="replyLength" label="Reply length" options={LENGTH} bind:value={d.replyLength} />
          <Segmented name="thinking" label="Thinks before replying" options={THINKING} bind:value={d.tuning.thinking} />
        </div>
        <div class="sample">
          <span class="sr-label-tight">Sounds a bit like</span>
          <p>{HUMOUR[Math.max(0, Math.min(3, d.humour))].sample}</p>
        </div>
        <label class="field narrow">
          <span class="sr-label-tight">Language</span>
          <input class="nm-text-input" name="language" maxlength="60" bind:value={d.language} placeholder="Whatever they write in" />
        </label>
      </section>

      <NeedVoices bind:tuning={d.tuning} groupHumour={d.humour} />

      <section class="block">
        <label class="field">
          <span class="sr-label-tight">Personality</span>
          <span class="help">How it comes across: one or two lines is plenty.</span>
          <textarea class="nm-text-input" name="persona" rows="2" maxlength="2000" bind:value={d.persona} placeholder="e.g. Dry, quick and a bit cheeky."></textarea>
        </label>
        {@render examples('persona')}
      </section>

      <section class="block">
        <label class="field">
          <span class="sr-label-tight">What the group is for</span>
          <span class="help">Who is in it, what they use it for, and how jkai can help. This shapes most of what it does.</span>
          <textarea class="nm-text-input" name="instructions" rows="4" maxlength="4000" bind:value={d.instructions} placeholder="e.g. My running club. Help plan routes and times and keep track of who is coming."></textarea>
        </label>
        {@render examples('instructions')}
      </section>

      <section class="block">
        <label class="field">
          <span class="sr-label-tight">Roast rules</span>
          <span class="help">Who can be teased, and what is off limits.{d.humour >= 2 && !d.roast.trim() ? ' Worth setting with humour this high.' : ''}</span>
          <textarea class="nm-text-input" name="roast" rows="2" maxlength="1000" bind:value={d.roast} placeholder="e.g. Everyone is fair game except about family."></textarea>
        </label>
        {@render examples('roast')}
      </section>

      <section class="block">
        <p class="help">Want to change the exact words it is given, including the base prompt and the ground rules? <button type="button" class="row-link" onclick={() => (tab = 'prompts')}>Open Prompts</button></p>
      </section>
    </div>

    <!-- ------------------------------------------------------ behaviour -->
    <div class="panel" role="tabpanel" hidden={tab !== 'behaviour'}>
      <section class="block">
        <h3 class="sr-label-tight">When it speaks</h3>
        <div class="cards3 sr-grid" data-kind="tiles" style="--layout-tile-min: 12rem">
          {#each ENGAGEMENT as o (o.value)}
            <label class="opt-card" class:on={d.engagement === o.value}>
              <input type="radio" name="engagement" value={o.value} bind:group={d.engagement} />
              <strong>{o.label}</strong>
              <span>{o.help}</span>
            </label>
          {/each}
        </div>
        <div class="row">
          <label class="field">
            <span class="sr-label-tight">Trigger words</span>
            <input class="nm-text-input" name="triggers" bind:value={d.triggers} placeholder="jkai" />
          </label>
          {#if d.engagement === 'chime_in'}
            <label class="field narrow">
              <span class="sr-label-tight">Joins in at most every (min)</span>
              <input class="nm-text-input" type="number" name="chimeCooldownMinutes" min="0" max="240" bind:value={d.chimeCooldownMinutes} />
            </label>
          {:else}
            <input type="hidden" name="chimeCooldownMinutes" value={d.chimeCooldownMinutes} />
          {/if}
        </div>
        <div class="row">
          <Segmented name="followOn" label="After it replies, keeps talking with" options={FOLLOW_ON} bind:value={d.followOn} />
          {#if d.followOn !== 'off'}
            <label class="field narrow">
              <span class="sr-label-tight">For (minutes)</span>
              <input class="nm-text-input" type="number" name="followOnMinutes" min="0" max="30" bind:value={d.followOnMinutes} />
            </label>
          {:else}
            <input type="hidden" name="followOnMinutes" value={d.followOnMinutes} />
          {/if}
        </div>
      </section>

      <section class="block">
        <h3 class="sr-label-tight">What it can do when asked</h3>
        <div class="feats sr-grid" data-kind="tiles" style="--layout-tile-min: 16rem">
          {#each otherFeatures as f (f.id)}
            <label class="feat" class:on={d.featuresOn[f.id]}>
              <input type="checkbox" name="feat_{f.id}" bind:checked={d.featuresOn[f.id]} />
              <span><strong>{f.label}</strong><span>{f.description}</span></span>
            </label>
          {/each}
        </div>
      </section>

      <section class="block" class:muted-block={d.readOnly || d.engagement === 'listen'}>
        <h3 class="sr-label-tight">Speaking first</h3>
        {#if d.readOnly}
          <p class="help">Read-only is on, so it never speaks first.</p>
        {:else if d.engagement === 'listen'}
          <p class="help">It only listens, so it never speaks first.</p>
        {/if}
        <label class="feat" class:on={d.nudges}>
          <input type="checkbox" name="nudges" bind:checked={d.nudges} />
          <span><strong>Remind the group of its plans</strong><span>A week before if details are still open, and on the morning of the day. Doesn't count towards the weekly limit.</span></span>
        </label>
        <div class="budget">
          <label class="field">
            <span class="sr-label-tight">Unprompted messages a week: <b>{d.unpromptedPerWeek}</b></span>
            <input type="range" name="unpromptedPerWeek" min="0" max="14" step="1" bind:value={d.unpromptedPerWeek} />
            <span class="help">{d.unpromptedPerWeek === 0 ? 'None: it never starts a conversation.' : d.unpromptedPerWeek <= 2 ? 'Occasional: rarely enough to feel welcome.' : d.unpromptedPerWeek <= 5 ? 'Regular: most weeks the group will hear from it.' : 'Chatty: only for a group that loves it.'} It backs off when ignored.</span>
          </label>
        </div>
        <div class="feats sr-grid" data-kind="tiles" style="--layout-tile-min: 16rem">
          {#each unpromptedFeatures as f (f.id)}
            <label class="feat" class:on={d.featuresOn[f.id]}>
              <input type="checkbox" name="feat_{f.id}" bind:checked={d.featuresOn[f.id]} />
              <span><strong>{f.label}</strong><span>{f.description}</span></span>
            </label>
          {/each}
        </div>
        {#if d.featuresOn.hooks}
          <label class="field">
            <span class="sr-label-tight">Interests for topical hooks</span>
            <textarea class="nm-text-input" rows="3" maxlength="1600" bind:value={d.tuning.interests} placeholder="One per line, e.g. Tottenham Hotspur, Glastonbury, Formula 1"></textarea>
            <span class="help">
              {#if !d.featuresOn.search}Web search is off, so no hooks are sent.{:else if !interestList.length}Add a few: nothing is looked up until there is at least one.{:else}After a quiet day, it searches the news on one of these (in turn) and starts from whatever would get people talking. Only the interest itself is searched.{/if}
            </span>
          </label>
          {#if interestSuggestions.length}
            <div class="chips">
              <span class="sr-label-tight">From the diary</span>
              {#each interestSuggestions as t (t)}<button type="button" class="chip-add" onclick={() => addInterest(t)}>+ {t}</button>{/each}
            </div>
          {/if}
        {/if}
        <div class="row">
          <label class="field narrow">
            <span class="sr-label-tight">Quiet from</span>
            <select class="nm-text-input" name="quietStart" bind:value={d.quietStart}>
              {#each HOURS as h (h)}<option value={h}>{hour(h)}</option>{/each}
            </select>
          </label>
          <label class="field narrow">
            <span class="sr-label-tight">Until</span>
            <select class="nm-text-input" name="quietEnd" bind:value={d.quietEnd}>
              {#each HOURS as h (h)}<option value={h}>{hour(h)}</option>{/each}
            </select>
          </label>
          <p class="help grow">Nothing unprompted between {hour(d.quietStart)} and {hour(d.quietEnd)}, UK time.</p>
        </div>
      </section>

      <section class="block">
        <h3 class="sr-label-tight">Memory and privacy</h3>
        <label class="feat" class:on={d.memory}>
          <input type="checkbox" name="memory" bind:checked={d.memory} />
          <span><strong>Remember this group</strong><span>Notes on people and running jokes, plans, and a diary after each lull. Kept with this group and used nowhere else.</span></span>
        </label>
        <label class="feat warnable" class:on={d.readOnly}>
          <input type="checkbox" name="readOnly" bind:checked={d.readOnly} />
          <span><strong>Read-only</strong><span>Keeps no notes, plans or diary and sends nothing unprompted. It still follows the recent chat so it can reply.</span></span>
        </label>
        <label class="field">
          <span class="sr-label-tight">Never mention in this group</span>
          <textarea class="nm-text-input" name="neverShare" rows="2" maxlength="2000" bind:value={d.neverShare} placeholder="One topic per line"></textarea>
        </label>
        {@render examples('neverShare')}
      </section>
    </div>

    <!-- --------------------------------------------- memory weighting -->
    <div class="panel" role="tabpanel" hidden={tab !== 'memory'}>
      <MemoryTuning
        bind:tuning={d.tuning}
        recall={live.recall}
        suggestions={finishSuggestions}
        off={memoryOff}
        offReason={d.readOnly ? 'Read-only is on, so no memory is read or kept.' : 'Memory is off for this group (Behaviour).'}
      />
    </div>

    <!-- -------------------------------------------------------- prompts -->
    <div class="panel" role="tabpanel" hidden={tab !== 'prompts'}>
      <GroupPrompts bind:tuning={d.tuning} bind:basePrompt={d.basePrompt} {defaultPrompt} preview={live.preview} />
    </div>

    <!-- --------------------------------------------------------- safety -->
    <div class="panel" role="tabpanel" hidden={tab !== 'safety'}>
      <GroupSafety {group} bind:tuning={d.tuning} preview={live.preview} {needs} {guardReasons} />
    </div>

    <div class="savebar" class:dirty={isDirty}>
        <span class="save-state">
          {#if status === 'saving'}Saving…
          {:else if isDirty}Unsaved changes
          {:else if status === 'saved'}Saved. Live in the group within ten seconds.
          {:else if status === 'error'}That didn't save. Check the message above.
          {:else}All changes saved{/if}
        </span>
        {#if isDirty}<button type="button" class="row-link" onclick={discard}>Discard</button>{/if}
        <button class="nm-save-btn" type="submit" disabled={!isDirty || status === 'saving'}>Save</button>
    </div>
  </form>

  {#if tab === 'memory'}
    <GroupMemory {group} {noteKinds} {agreementStatuses} />
  {/if}

  {#if tab === 'overview'}
    <form
      class="danger"
      method="POST"
      action="?/deleteGroup"
      use:enhance={({ cancel }) => {
        if (!confirm(`Forget ${group.name || 'this group'}? Its settings, transcript, notes, plans and diary are deleted.`)) cancel();
        return keep();
      }}
    >
      <input type="hidden" name="jid" value={group.jid} />
      <span class="help">Forgetting deletes this group's settings and everything jkai remembers about it. It reappears, switched off, if anyone writes there again.</span>
      <button class="row-link danger" type="submit">Forget this group</button>
    </form>
  {/if}
</div>

<style>
  .chips { display: flex; flex-wrap: wrap; gap: 0.35rem; align-items: center; }
  .chips .sr-label-tight { margin-right: 0.3rem; }
  .chip-add { max-width: 100%; overflow-wrap: anywhere; text-align: left; }
  .chip-add { border: 1px dashed var(--accent-ink); color: var(--accent-ink); border-radius: 100px; padding: 0.1rem 0.6rem; font-size: var(--fs-body-sm); background: none; font-family: inherit; cursor: pointer; }
  .ed { display: flex; flex-direction: column; gap: 0.9rem; min-width: 0; }
  .ed-hd { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start; gap: 0.75rem; }
  .ed-title h2 { margin: 0; font-family: var(--font-display); font-weight: 800; font-size: var(--fs-h3, 1.4rem); line-height: 1.1; }
  .meta { margin: 0.25rem 0 0; font-family: var(--font-mono); font-size: var(--fs-label-xs); color: var(--text-muted); letter-spacing: 0.04em; }
  .help { margin: 0; font-size: var(--fs-body-sm); color: var(--text-secondary); }
  .grow { flex: 1; align-self: center; }

  .power { display: inline-flex; align-items: center; gap: 0.55rem; cursor: pointer; font-family: var(--font-mono); font-size: var(--fs-label-xs); text-transform: uppercase; letter-spacing: 0.1em; color: var(--text-muted); }
  .power input { position: absolute; opacity: 0; width: 1px; height: 1px; }
  .power-track { width: 38px; height: 20px; border: 1px solid var(--line-strong); border-radius: 100px; position: relative; background: var(--bg); }
  .power-knob { position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 100px; background: var(--text-muted); }
  .power.on { color: var(--success); }
  .power.on .power-track { background: var(--success); border-color: var(--success); }
  .power.on .power-knob { left: 20px; background: var(--bg); }
  .power:has(input:focus-visible) .power-track { outline: 2px solid var(--accent); outline-offset: 2px; }

  .notice { display: flex; flex-wrap: wrap; gap: 0.4rem 1rem; align-items: center; padding: 0.55rem 0.8rem; border: 1px solid var(--warn); color: var(--text-primary); font-size: var(--fs-body-sm); }
  .notice form { display: inline; }

  .nm-tabs { margin-bottom: 0; }
  .dot { display: inline-block; width: 6px; height: 6px; border-radius: 100px; background: var(--accent); margin-left: 0.35rem; vertical-align: middle; }
  .dot.bad { background: var(--error); }

  .glance { display: grid; gap: 0.6rem; }
  .tile { text-align: left; background: none; border: 1px solid var(--line-strong); padding: 0.65rem 0.8rem; display: flex; flex-direction: column; gap: 0.2rem; cursor: pointer; color: var(--text-primary); font: inherit; min-width: 0; }
  .tile:hover { border-color: var(--accent); }
  .tile.bad { border-color: var(--error); }
  .tile b { font-family: var(--font-display); font-weight: 800; font-size: 1.35rem; line-height: 1.1; overflow-wrap: anywhere; }
  .tile.bad b { color: var(--error); }
  .tile small { font-family: var(--font-mono); font-size: var(--fs-label-xs); font-weight: 400; color: var(--text-muted); }
  .tile > span:last-child { font-size: var(--fs-body-sm); color: var(--text-secondary); }

  .panel { display: flex; flex-direction: column; gap: 1.1rem; }
  .panel[hidden] { display: none; }
  .block { display: flex; flex-direction: column; gap: 0.55rem; padding-bottom: 1.1rem; border-bottom: 1px solid var(--line-hair); }
  .block:last-child { border-bottom: 0; }
  .block h3 { margin: 0; }
  .block-hd { display: flex; justify-content: space-between; align-items: baseline; }
  .muted-block :is(.feat, .budget, .row) { opacity: 0.55; }

  .summary { margin: 0; padding-left: 1.1rem; font-size: var(--fs-body); line-height: 1.55; display: flex; flex-direction: column; gap: 0.2rem; }

  .progress { height: 4px; background: var(--line-hair); }
  .progress span { display: block; height: 100%; background: var(--success); }
  .steps { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
  .steps li { display: grid; grid-template-columns: 1.4rem 1fr auto; gap: 0.6rem; align-items: start; padding: 0.5rem 0; border-bottom: 1px solid var(--line-hair); }
  .steps li:last-child { border-bottom: 0; }
  .tick { width: 1.1rem; height: 1.1rem; border: 1px solid var(--line-strong); border-radius: 100px; display: grid; place-items: center; margin-top: 0.1rem; }
  .steps li.done .tick { background: var(--success); border-color: var(--success); }
  .tick svg { width: 0.75rem; height: 0.75rem; fill: none; stroke: var(--bg); stroke-width: 2; }
  .step-body strong { font-size: var(--fs-body-sm); }
  .steps li.done .step-body strong { color: var(--text-secondary); font-weight: 500; }
  .step-body p { margin: 0.15rem 0 0; font-size: var(--fs-body-sm); color: var(--text-secondary); }
  .opt { margin-left: 0.45rem; font-family: var(--font-mono); font-size: var(--fs-label-xs); text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-ghost); }

  .presets { display: grid; gap: 0.6rem; }
  .preset { text-align: left; background: none; border: 1px solid var(--line-strong); padding: 0.7rem 0.8rem; display: flex; flex-direction: column; gap: 0.25rem; cursor: pointer; color: var(--text-primary); font: inherit; }
  .preset:hover { border-color: var(--accent); background: var(--accent-tint-08); }
  .preset strong { font-size: var(--fs-body-sm); }
  .preset span { font-size: var(--fs-body-sm); color: var(--text-secondary); }
  .note-ok { margin: 0; font-size: var(--fs-body-sm); color: var(--success); }

  .cmds { margin: 0; display: grid; gap: 0.5rem 1.25rem; }
  .cmds dt { font-family: var(--font-mono); font-size: var(--fs-label); color: var(--accent-ink); }
  .cmds dd { margin: 0.1rem 0 0; font-size: var(--fs-body-sm); color: var(--text-secondary); }

  .grid2 { display: grid; gap: 1rem 1.5rem; }
  .sample { border-left: 2px solid var(--accent); padding: 0.3rem 0 0.3rem 0.7rem; }
  .sample p { margin: 0.2rem 0 0; font-size: var(--fs-body-sm); }

  .field { display: flex; flex-direction: column; gap: 0.3rem; min-width: 0; }
  .field.narrow { max-width: 14rem; }
  .field textarea { width: 100%; resize: vertical; box-sizing: border-box; }
  .field :is(input:not([type='range']), select) { width: 100%; box-sizing: border-box; }
  .row { display: flex; flex-wrap: wrap; gap: 0.75rem 1.25rem; align-items: flex-end; }
  .row > .field:not(.narrow) { flex: 1; min-width: 12rem; }

  .ex { display: flex; flex-wrap: wrap; gap: 0.35rem; align-items: center; }
  .ex-hd { font-family: var(--font-mono); font-size: var(--fs-label-xs); text-transform: uppercase; letter-spacing: 0.1em; color: var(--text-ghost); }
  .ex-chip { background: none; border: 1px solid var(--line-hair); border-radius: 100px; padding: 0.2rem 0.65rem; font: inherit; font-size: var(--fs-body-sm); color: var(--text-secondary); cursor: pointer; text-align: left; max-width: 100%; white-space: normal; text-transform: none; letter-spacing: normal; }
  .ex-chip:hover { border-color: var(--accent); color: var(--text-primary); }

  .cards3 { display: grid; gap: 0.6rem; }
  .opt-card { position: relative; border: 1px solid var(--line-strong); padding: 0.7rem 0.8rem; display: flex; flex-direction: column; gap: 0.25rem; cursor: pointer; }
  .opt-card input { position: absolute; opacity: 0; inset: 0; margin: 0; cursor: pointer; }
  .opt-card strong { font-size: var(--fs-body-sm); }
  .opt-card span { font-size: var(--fs-body-sm); color: var(--text-secondary); }
  .opt-card.on { border-color: var(--text-primary); background: var(--text-primary); color: var(--bg); }
  .opt-card.on span { color: var(--bg); opacity: 0.85; }
  .opt-card:has(input:focus-visible) { outline: 2px solid var(--accent); outline-offset: 2px; }

  .feats { display: grid; gap: 0.5rem; }
  .feat { display: flex; gap: 0.6rem; align-items: flex-start; border: 1px solid var(--line-hair); padding: 0.6rem 0.7rem; cursor: pointer; }
  .feat.on { border-color: var(--accent-ink); }
  .feat.warnable.on { border-color: var(--warn); }
  .feat input { margin-top: 0.2rem; accent-color: var(--accent-ink); }
  .feat > span { display: flex; flex-direction: column; gap: 0.15rem; }
  .feat strong { font-size: var(--fs-body-sm); }
  .feat > span > span { font-size: var(--fs-body-sm); color: var(--text-secondary); }

  .budget input[type='range'] { width: 100%; max-width: 26rem; accent-color: var(--accent); }
  .budget b { color: var(--accent); font-family: var(--font-mono); }

  details.base summary { cursor: pointer; }
  .rules-text { white-space: pre-wrap; font-size: var(--fs-body-sm); color: var(--text-secondary); margin: 0; }
  .mono { font-family: var(--font-mono); }

  .savebar {
    display: flex;
    align-items: center;
    gap: 1rem;
    justify-content: flex-end;
    padding: 0.65rem 0.9rem;
    margin-top: 1rem;
    background: var(--surface-elevated);
    border-top: 2px solid var(--line-strong);
  }
  .savebar.dirty { border-top-color: var(--accent); position: sticky; bottom: 0; z-index: 2; }
  .save-state { margin-right: auto; font-family: var(--font-mono); font-size: var(--fs-label-xs); text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-muted); }
  .savebar.dirty .save-state { color: var(--accent); }
  .nm-save-btn:disabled { opacity: 0.45; cursor: default; }

  .danger { display: flex; flex-wrap: wrap; gap: 0.5rem 1rem; align-items: center; justify-content: space-between; border: 1px dashed var(--line-strong); padding: 0.7rem 0.9rem; }
</style>
