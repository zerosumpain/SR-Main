<script lang="ts">
  // How the landing page's pixel character works, for anyone who clicked him.
  // A Report (decision 1): it argues one thing — he is not random — from the
  // cover down through lettered bands of evidence.
  import PageFrame from '$lib/components/sr/PageFrame.svelte';
  import CoverBand from '$lib/components/sr/CoverBand.svelte';
  import SectionHead from '$lib/components/sr/SectionHead.svelte';
  import CombinationTable from '$lib/components/rambler/CombinationTable.svelte';
  import RamblerGallery from '$lib/components/rambler/RamblerGallery.svelte';
  import RamblerNow from '$lib/components/rambler/RamblerNow.svelte';
  import RamblerPlayground from '$lib/components/rambler/RamblerPlayground.svelte';
  import RamblerSim from '$lib/components/rambler/RamblerSim.svelte';
  import { loadRamblerPreference, rambler, toggleRambler } from '$lib/landing/ramblers/visibility.svelte';
  import { onMount } from 'svelte';
  import type { PageData } from './$types';

  let { data }: { data: PageData } = $props();
  onMount(loadRamblerPreference);
</script>

<svelte:head>
  <title>How the rambler works — Strange Ramblings</title>
  <meta name="description" content="The little man on the home page: what he does, why he does it, and what he knows about my day." />
</svelte:head>

<PageFrame type="report" path="/rambler" footer={['strangeramblings.com/rambler', "The home page's resident", 'He never actually swears']}>
  {#snippet head()}
    <CoverBand
      kicker="Strange ramblings · the home page's resident"
      title={['How the', 'rambler works']}
      strap="The little man on the home page: what he does, why he does it, and what he knows about my day."
      deck={[
        { label: 'Drives', value: '8', sub: 'rising and wearing off' },
        { label: 'Tempers', value: '1', sub: 'at most, per visit' },
        { label: 'Private numbers', value: '0', sub: 'only what the page prints', tone: 'good' },
      ]}
    />
  {/snippet}

  <section class="band">
    <div class="inner rb">
      <SectionHead kicker="A / The repertoire" title={["Everything", "he does"]} />
      <p class="lede rb-lede">The little man on the home page isn't picking things at random. He has a body clock, a few needs that build up and wear off, and a loose connection to my actual day, so when he puts the kettle on at eleven or falls asleep on the sofa after a bad night, there's a reason behind it. This page shows how that works, and what he does and doesn't know.</p>
      <p>
        He's drawn fresh every frame from a little skeleton, so his feet stay planted when he walks and his hands actually reach
        the ledges he climbs. He turns side on to get about and faces you when his face is the point, which is most of the
        interesting bits.
      </p>
      <p>
        He's also the same JKai who lives in Wildmind's valley, so he keeps the valley's habits when he's out here - he chops
        wood for a fire and sits by it on cold evenings, picks berries, fishes (mostly fish, now and then a boot), watches the
        rabbits at dawn and dusk and keeps adding to a project list that only ever gets longer. When he's got the energy he
        shows off a bit too, with a backflip, a handstand or some juggling, and if your mouse wanders near him there's a fair
        chance he'll do one for you.
      </p>
      <RamblerGallery />
    </div>
  </section>

  <section class="band tint">
    <div class="inner rb">
      <SectionHead kicker="B / Live" title={["What he's up to", "right now"]} />
      <RamblerNow day={data.day} />
    </div>
  </section>

  <section class="band">
    <div class="inner rb">
      <SectionHead kicker="C / Drives" title={["How he", "decides"]} />
      <p>
        He has eight drives, each one rising and falling on a timescale borrowed from how people actually work. Sleep pressure
        builds the longer he's been up, offset by a body clock that sags after lunch and perks up in the early evening (the
        two-process model sleep researchers have used since the eighties). Sitting about makes him restless, reading wears his
        brain out and pottering in the garden puts it back, a pulse that's up with no exercise behind it winds him up, and
        there's a meal clock with a cup of tea at eleven and half three, because of course there is.
      </p>
      <p>
        Every activity eases some of those needs and costs some energy. He picks in proportion to how much each would help rather
        than always taking the best, which is how animals spread their time too, then sticks with it until the need is mostly
        met, and goes off things he's just done for a while. When two needs are neck and neck he dithers and scratches his head.
      </p>
      <RamblerSim />
    </div>
  </section>

  <section class="band tint">
    <div class="inner rb">
      <SectionHead kicker="D / Signals" title={["How my day", "adds up"]} />
      <p>
        No single reading says much on its own, so he reads them together. The useful trick is a pulse that's higher than my
        movement explains, which researchers have used as a sign of mental strain since the seventies, because a racing heart
        while I'm walking up a hill is just a hill, and the same heart rate while I'm sat at a desk at three in the afternoon
        usually means something has gone sideways at work. He looks at how much I've moved in the last 45 minutes, my pulse,
        and the time of day, and if the phone hasn't synced lately he assumes nothing rather than guessing.
      </p>
      <CombinationTable />
      <p>
        These lean his needs rather than taking over, so a stressful afternoon makes stress episodes, tea and a sit-down
        breather much likelier without stopping him doing anything else. He only ever boils over once a visit, whatever set it off.
      </p>
    </div>
  </section>

  <section class="band">
    <div class="inner rb">
      <SectionHead kicker="E / Movement" title={["How he", "gets about"]} />
      <p>
        The home page is a wall of posters with a pole down its right-hand side and a ledge on it for each one. He goes up and down
        that as you scroll, hand over hand, exactly as fast as one poster turns into the next, so the length of rope above him is
        how far you've come. Stop half way between two and he's stuck there holding on. Press a ledge a long way off and he slides.
      </p>
      <p>
        At the bottom, by the doors, he gets off and has the floor to himself. There he treats parts of the page as floors: small
        gaps he jumps, the side of a box he climbs like a climbing wall, and anywhere else he fires a grappling hook and goes up the
        rope, reeling it in after him so nothing's left on the page. If you scroll away he comes looking for you. Here he is on a
        little model page.
      </p>
      <RamblerPlayground />
    </div>
  </section>

  <section class="band tint">
    <div class="inner rb">
      <SectionHead kicker="F / The page" title={["What he makes", "of the page"]} />
      <p>
        When you stop at a poster he gives you a moment, then has his say about it, using the figures that poster is already
        printing and nothing else. He has a handful of things to say about each and goes through them all before he repeats one.
      </p>
      <ul>
        <li>At the crowd he waves back, and would like to know who brought biscuits.</li>
        <li>At the news and the calls he gets his phone out. Nobody has rung.</li>
        <li>At the argument board he holds his head.</li>
        <li>At the questions he has a think of his own. His was about tea.</li>
        <li>At the releases he gives them a round of applause.</li>
        <li>At my heart rate he puts a hand on his chest and feels for his own, in time with mine when there's a fresh reading.</li>
        <li>At the valley he keeps quiet about the one who looks like him.</li>
        <li>At the doors he picks one of the two newest posts and reads it, and at the very bottom he tells you that's the lot.</li>
      </ul>
      <p>
        If a figure isn't answering he says so, or talks about something else. He doesn't make one up.
      </p>
      <p>
        He notices you too. He stops talking the moment you scroll, he keeps his speech bubble off whatever there is to read, and if
        there's nowhere to put it he keeps it to himself. Press Hold still and he holds still with the page, and if your device asks
        for less movement he never starts.
      </p>
    </div>
  </section>

  <section class="band">
    <div class="inner rb">
      <SectionHead kicker="G / Privacy" title={["What he knows,", "and what he doesn't"]} />
      <ul>
        <li>The time and weather where I am, and my pulse when the reading is fresh.</li>
        <li>
          Rough bands about today, never the numbers behind them, such as whether I've exercised, whether I've been on my feet a
          lot or a little, whether I slept well and how recovered I am.
        </li>
        <li>
          Whether I've been sat still, pottering or properly moving in the last 45 minutes, again as a band, which together with my
          pulse is how he guesses I'm having a stressful afternoon. It's a guess, and he's wrong about as often as you'd expect.
        </li>
        <li>
          Nothing about where anyone is. He goes to bed by the clock rather than when I do, because a site that shows the house
          asleep is telling strangers it's empty.
        </li>
        <li>He loses his temper at most once a visit, only ever at a hook or a cloud or a car, and he never actually swears.</li>
      </ul>
      <p>
        <button type="button" class="btn" onclick={toggleRambler}>{rambler.hidden ? 'Bring back the rambler' : 'Tuck in the rambler'}</button>
        <span class="hint">if you'd rather read the home page without him.</span>
      </p>
    </div>
  </section>

  <section class="band tint rb-sources">
    <div class="inner rb">
      <SectionHead kicker="H / Sources" title={["Where the ideas", "come from"]} />
      <ol>
        <li>Borbély, A. A. (1982). A two process model of sleep regulation. <i>Human Neurobiology</i>, 1, 195–204.</li>
        <li>Monk, T. H. (2005). The post-lunch dip in performance. <i>Clinics in Sports Medicine</i>, 24(2).</li>
        <li>Rosekind, M. R. et al. (1995). Alertness management: strategic naps in operational settings. <i>Journal of Sleep Research</i>, 4(S2).</li>
        <li>Kaplan, S. (1995). The restorative benefits of nature. <i>Journal of Environmental Psychology</i>, 15, 169–182.</li>
        <li>Dunstan, D. W. et al. (2012). Breaking up prolonged sitting reduces postprandial glucose and insulin responses. <i>Diabetes Care</i>, 35, 976–983.</li>
        <li>Herrnstein, R. J. (1961). Relative and absolute strength of response as a function of frequency of reinforcement. <i>Journal of the Experimental Analysis of Behavior</i>, 4, 267–272.</li>
        <li>McFarland, D. J. &amp; Sibly, R. M. (1975). The behavioural final common path. <i>Philosophical Transactions of the Royal Society B</i>, 270, 265–293.</li>
        <li>Tinbergen, N. (1952). "Derived" activities. <i>Quarterly Review of Biology</i>, 27, 1–32.</li>
        <li>Dollard, J. et al. (1939). <i>Frustration and Aggression</i>. Berkowitz, L. (1989), <i>Psychological Bulletin</i>, 106, 59–73.</li>
        <li>Blix, A. S., Strømme, S. B. &amp; Ursin, H. (1974). Additional heart rate, an indicator of psychological activation. <i>Aerospace Medicine</i>, 45, 1219–1222.</li>
        <li>Myrtek, M. (2004). <i>Heart and Emotion: Ambulatory Monitoring Studies in Everyday Life</i>. Hogrefe &amp; Huber.</li>
        <li>Walker, M. (1980). <i>The Lexicon of Comicana</i>, for grawlix and emanata.</li>
        <li>Thomas, F. &amp; Johnston, O. (1981). <i>The Illusion of Life</i>. Williams, R. (2001). <i>The Animator's Survival Kit</i>.</li>
      </ol>
    </div>
  </section>
</PageFrame>

<style>
  /* Reading copy inside the bands: the body face at a reading measure. The
     parts (gallery, readouts, the model page) keep their own widths. */
  .rb {
    display: grid;
    gap: 1rem;
  }
  .rb > :global(.sh) {
    margin-bottom: calc(var(--head-gap) - 1rem);
  }
  .rb-lede {
    font-size: var(--fs-body);

    margin: 0;
  }
  .rb > p,
  .rb > ul {
    font-family: var(--font-body);
    font-size: 1.0625rem;
    line-height: 1.65;
    color: var(--text-secondary);

    margin: 0;
  }
  ul {
    padding-left: 1.25rem;
    list-style: square;
    display: grid;
    gap: 0.4rem;
  }
  .hint {
    color: var(--text-muted);
    margin-left: 0.4rem;
  }
  .rb-sources ol {
    margin: 0;
    padding-left: 1.4rem;
    display: grid;
    gap: 0.35rem;
    font-size: var(--fs-body-sm);
    line-height: 1.5;
    color: var(--text-secondary);

  }
</style>
