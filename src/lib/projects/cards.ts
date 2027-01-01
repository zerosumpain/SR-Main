// The hand-built cards on /projects, as data.
//
// They used to be fifteen copies of the same 37-line block of markup, each
// carrying its own font sizes and colours inline. That is how a page drifts out
// of the design system: restyling it meant editing the same card fifteen times
// and missing one, and the copy — the only part that actually differs — was
// buried in the middle of it.
//
// The shape is deliberately the one `resolveProjectCard` already returns for an
// AI-built project, so both kinds of card render through ONE snippet and cannot
// diverge again. Order is editorial, and is the order they appear in.
//
// Visibility is NOT here. Whether a card is shown is the server's answer
// (`data.cards`, filtered in +page.server.ts), keyed by `key` — and every key must also appear in
// STATIC_PROJECT_KEYS or its toggle silently 400s. `registry-cards.test.ts`
// guards that parity against this array.

// The card's shape lives in $lib/projects/views beside the four views that
// draw it; re-exported so every existing import keeps working.
import type { ProjectCard } from '$lib/projects/views';
import { sharePacksFor } from '$lib/projects/share-pack';
export type { ProjectCard };

export const PROJECT_CARDS: ProjectCard[] = [
  {
    key: 'engine-room',
    href: '/projects/engine-room',
    label: 'Open The Engine Room',
    kind: 'Field study',
    tag: 'Interactive · Three features, explained',
    title: 'The Engine Room — Daydream, Build and the App',
    blurb:
      'Three parts of this site that aren’t ordinary. Daydream thinks about my life on spare cycles, one narrow question at a time, and writes down what’s worth my attention. Build turns the ideas I accept into real changes to the site, with a brief, a running preview and tests, and only ever reaches production through a pull request. And the iPhone app carries it all into my pocket, onto the Lock Screen, the watch and Siri. Every stage, limit and count on the pages is read from the running code, so the study changes when the features do.',
    chips: 'daydream · autonomous builds · iPhone · live from the code',
  },

  {
    key: 'supply-chain-monitor',
    href: '/projects/supply-chain-monitor',
    label: 'Open Supply Chain Monitor',
    kind: 'Working tool',
    tag: 'Interactive · Supplier risk',
    title: 'Supply Chain Monitor — a monthly pulse on the suppliers we depend on',
    blurb:
      'Scores every supplier our clients rely on across seven dimensions — filed accounts, filings and governance, contracts won and lost on re-tender, share price, news, and the countries, fuel and shipping routes they depend on — with the evidence behind each number. Models how risk travels through the supply chain to each client, and runs scenarios such as a fuel shortage or a Red Sea closure.',
    chips: 'supplier risk · re-tender losses · supply chain model · scenarios · public data',
  },

  {
    // The red team is a part of Policy Lab, on that app's own host and behind
    // its own sign-in; /projects/policy-red-team sends the reader there
    // ($lib/projects/elsewhere). Private by default.
    key: 'policy-red-team',
    href: '/projects/policy-red-team',
    label: 'Open Policy Red Team',
    kind: 'Working tool',
    tag: 'Sign-in · Policy stress test',
    title: 'Policy Red Team — find the hole before somebody else does',
    blurb:
      'I built this to argue with a policy before anybody else gets the chance. It takes a white paper and works out who has to do what, what the plan is quietly assuming, and how each body could follow the rules and still beat the point of them. Then it challenges its own findings before writing them up, and every one leads back to the page it came from. Private by default.',
    chips: 'policy documents · weak points · assumptions · cited to the page',
    separateApp: true,
  },

  {
    key: 'national-curriculum',
    href: '/projects/national-curriculum',
    label: 'Open the National Curriculum Explorer',
    kind: 'Tool',
    tag: 'Interactive · Open data',
    title: 'National Curriculum Explorer — the 2028 Draft, Statement by Statement',
    blurb:
      'The draft national curriculum for England for 2028, read from the open dataset Oak National Academy released on 30 November 2026. Browse all 2,055 content statements by subject, strand and sub-strand; filter by key stage, year and pupil tier; search across statements, sub-statements and examples; see how a strand builds from age 5 to 16; and download any view as CSV or JSON.',
    chips: 'DfE · Oak National Academy · OGL v3 · 2,055 statements',
    separateApp: true,
  },

  {
    key: 'jkai-3d',
    href: '/projects/jkai-3d',
    label: 'Meet JKai',
    kind: 'Tool',
    tag: 'Interactive · 3D · Speech',
    title: 'JKai in 3D — Thirty Muscles and Something to Say',
    blurb:
      "I gave JKai a head. Type something, choose how he feels about it, and he says it. Nothing on his face is a stored expression: thirty kinds of muscle pull one low-poly skin, and speech, feelings, glances and blinks all go through them. Take the skin off to watch them work, or pull one yourself while he's talking.",
    chips: 'three.js · Pocket TTS · facial muscles · 23 feelings',
    separateApp: true,
  },

  {
    key: 'airspace',
    href: '/projects/airspace',
    label: 'Open Airspace',
    kind: 'Tool',
    tag: 'Interactive · Open data · 3D map',
    title: 'Airspace — There Is a Motorway Over Darlington',
    blurb:
      "I live under a lot of flightpaths, some of them Amazon's delivery drones, so I put them all on a 3D map. It draws every aircraft an open network of receivers heard over the town and leaves the trails up, and I can colour and filter them by type, speed, height and time of day. The drones get their own view, trip by trip, with where each one stopped, how long it was up and how far it went. A drone flies low enough that the receivers miss some of it, and the map says so where they did.",
    chips: 'adsb.lol · ODbL · Mapbox · delivery drones · corridors',
    separateApp: true,
  },

  {
    key: 'local-plan-navigator',
    href: '/projects/local-plan-navigator',
    label: 'Open the Local Plan Navigator',
    kind: 'Prototype',
    tag: 'GOV.UK-style service · Planning',
    title: 'Local Plan Navigator — Thirty Months, Three Gateways, One Map',
    blurb:
      'A GOV.UK-style prototype for navigating England\'s local plan process, with stage maps, a timeline planner, checklists, cited search and model-assisted answers. Private by default; share it with a link.',
    chips: 'GOV.UK Frontend · 2026 Regulations · NPPF · cited answers',
  },

  {
    key: 'data-spine',
    href: '/projects/data-spine',
    label: 'Open The Data Spine',
    kind: 'Field study',
    tag: 'Interactive · Identity and data flow',
    title: 'The Data Spine — Know Every Child, Move the Question',
    blurb:
      'The case for two improvements to how education data works in England: one identity that follows every child across their life, and a federated network where questions travel to the data and only answers come back, with a receipt for every exchange. Follow a steady childhood and a turbulent one, send questions from DfE, councils, schools and a mayoral authority through the same front door, and weigh the design against seventeen other education systems.',
    chips: 'identity · federation · trust ledger · benchmark · cited',
  },

  {
    key: 'spine',
    href: '/projects/spine',
    // Recipients get the project's own domain; data-spine.com shows its holding
    // page to anyone without a live link.
    shareBase: 'https://data-spine.com/',
    // The Spine asks for a link's password itself; the owner chooses per link.
    // Mirrors SHARE_PASSWORD_KEYS ($lib/projects/share-password), which the
    // share API reads; owner-cards.test.ts holds the two to each other.
    sharePassword: true,
    // A link opens the DfE pack (the default) or the schools pack; the Spine
    // pins its reader to that one. The list lives in $lib/projects/share-pack.
    sharePacks: sharePacksFor('spine'),
    label: 'Open The Spine',
    kind: 'Field study',
    tag: 'Interactive · Identity and accredited sharing',
    title: 'The Spine',
    blurb:
      'How I think we should join up what the system already knows about a child, written from inside DfE. One protected identity that borrows the NHS number rather than inventing a new one, and a network of accredited partners who ask lawful questions of records where they already sit, with a receipt the family can read. Fourteen chapters, an ink drawing of the spine and its ribs, and a lens for whoever is reading.',
    chips: 'identity · federation · receipts · standards · vendor lock-in · cited',
  },

  {
    key: 'policy-engine',
    href: '/projects/policy-engine',
    label: 'Open Education Policy Modelling',
    kind: 'Field Study №4',
    tag: 'Interactive · Policy sim',
    title: 'Education Policy Modelling — England Schools Simulator',
    blurb:
      'A research-backed, system-dynamics simulation of England\'s schools, 2025–2040. Pull the policy levers — SEND & EHCP reform, pupil premium, attendance, early years, the 6,500-teacher pledge, curriculum reform — and watch the disadvantage gap, attainment, the SEND funding deficit and NEET respond in real calculations. Every effect size is sourced or flagged as an assumption, with Monte-Carlo uncertainty and sensitivity analysis.',
    chips: 'system dynamics · Monte-Carlo · cited',
  },

  {
    key: 'scs-earnings',
    href: '/projects/scs-earnings/',
    label: 'Open Senior Civil Servant Earnings',
    kind: 'Field Study №6',
    tag: 'Interactive · Pay data',
    title: 'Senior Civil Servant Earnings — Fifteen Years of Whitehall Pay',
    blurb:
      'How many mandarins out-earn the Prime Minister? What is a digital director worth against a policy one? Plot the pay of the 46,595 most senior posts across 25 government departments, 2010–2026 — by department, profession, grade and the DDaT-vs-policy split, in real terms or nominal. Built entirely on gov.uk organogram transparency data, with a full glass-box method.',
    chips: 'gov.uk data · 46,595 posts · OGL',
  },

  {
    // Linework is its own app behind the site's gateway, hosted as Casebook is
    // (SR-Infra registry `linework`, audience sr-linework). Only the owner gets
    // anything from it, whatever this card says. Private by default.
    key: 'linework',
    href: '/projects/linework',
    label: 'Open Linework',
    kind: 'Working tool',
    tag: 'Owner sign-in · Drawing studio',
    title: 'Linework: say it, and see it drawn',
    blurb:
      'I built this because the best explanation is often a picture that moves. I say what I want explained, it puts a few ideas side by side, and the one I pick is drawn by hand, checked by a camera and a critic, and put in the library. Then I can play it full screen, step through it, change its words and colours, and take it away as a picture or a film. Private by default.',
    chips: 'moving drawings · side by side ideas · films and pictures · independent app',
    separateApp: true,
  },

  {
    // Casebook runs on porkserv as its own SvelteKit app, served at
    // /projects/casebook through the site's gateway (SR-Infra registry
    // `casebook`, audience sr-casebook). The owner gets the whole app; while it
    // is private nobody else gets anything, and once public a reader still needs
    // one of Casebook's own pack links. Private by default.
    key: 'casebook',
    href: '/projects/casebook',
    label: 'Open Casebook',
    kind: 'Working tool',
    tag: 'Owner sign-in · Evidence packs',
    title: 'Casebook — the evidence under the slides',
    blurb:
      'I built this to make a case properly. Research keeps a claim only if its quote is really on the page it came from, the chapters are written from those claims and rewritten for whoever is reading them, and a short deck sits on top where every point opens the evidence underneath. One editor takes a pack from a question to something I can share, asking me at each step or deciding for itself. Private by default.',
    chips: 'claims with receipts · audiences · slide builds · independent app',
    separateApp: true,
  },

  {
    key: 'data-standard-designer',
    href: '/projects/data-standard-designer',
    label: 'Open the Data Standard Designer',
    kind: 'Tool',
    tag: 'Interactive · Standards',
    title: 'Data Standard Designer — Design & Publish a Dataset Standard',
    blurb:
      'A workbench for technical teams to design and publish a dataset standard, grounded in the data standards government already runs — DfE, NHS, ONS, local-gov and W3C. Capture what the data is for, get a schema proposed from established standards, see the live impact on interoperability, assurance and adoption, then export a publication-grade standard with the evidence pack behind it. Two modes: business analyst and data architect.',
    chips: 'interoperability · assurance · JSON Schema · DCAT-AP',
  },

  {
    key: 'dfe-data-strategy',
    href: '/projects/dfe-data-strategy',
    label: 'Open Keystone',
    kind: 'Tool',
    tag: 'Interactive · Data strategy',
    title: 'Keystone — An Education Strategy Workbench',
    blurb:
      'Understand the pressures on an education department\'s use of data — from across government, from its own policy agenda, and from a vast partner system — and shape a strategy that can deliver against them. A research-grounded landscape of pressures, frameworks and the data-sharing legal stack, plus a private workbench: set your posture and investment levers, and a transparent engine scores coverage, maturity and the tensions you create. Upload your own strategy docs to synthesise them in. Companion to the Policy Engine.',
    chips: 'pressures · trade-offs · maturity · cited',
  },

  {
    key: 'warm-little-pond',
    href: '/projects/warm-little-pond/',
    label: 'Open Warm Little Pond',
    kind: 'Simulation',
    tag: 'Interactive · WebGL',
    title: 'Warm Little Pond — Life, With Nobody Helping',
    blurb:
      "I built a young planet and left it alone. The sea moves, the vents steam, and chains of chemistry join up by chance in the drying mud. If one of them starts copying itself I get life, and if it doesn't I get a quiet beach. Nothing alive is ever put in and nothing is rewarded. I can fly over the land, dive down to single cells, speed up time and follow the family tree, or take one of the rules away and see what breaks. The obvious guess is that cells join together so they don't get eaten, and sixteen pairs of runs couldn't find any sign of it.",
    chips: 'WebGL · origin of life · evolution · live experiments',
  },

  {
    // Wildmind runs on its own host and is served at /wildmind/ through the
    // site's tunnel (SR-Infra registry `wildmind`). It asks Main's session
    // authority (audience sr-wildmind) about every request: the owner gets the
    // whole app; a live share link from this card, or a signed-in person the
    // owner has invited in Wildmind itself, gets a read-only view. Private by
    // default; share it with a link.
    key: 'wildmind',
    href: '/wildmind/',
    label: 'Open Wildmind',
    kind: 'Simulation',
    tag: 'Live · watch by invitation',
    title: 'Wildmind — survivors who invent',
    blurb:
      'Two characters, JKai and a companion, whose minds are Claude, survive in an open world that grows as they explore. Every tool, building and vehicle is designed by the model, checked against what they have actually discovered, and drawn from primitive shapes in the browser. Nothing is pre-made, and spaceflight is possible but a very long way off.',
    chips: 'Three.js · Claude · open world · independent app',
  },

  {
    key: 'archetype',
    href: '/projects/archetype/',
    label: 'Open Archetype',
    kind: 'Field Study №7',
    tag: 'Playable · WebGL',
    title: 'Archetype — an arms race you can watch',
    blurb:
      'An isometric 4X board game whose real subject is the AI. Six named strategists — the Spear, the Jackal, the Sprawl, the Ledger, the Concord, the Bulwark — build models of each other from what they can see through the fog, bend their strategy to exploit what they infer, and provoke each other into counter-adapting. A strategy observatory shows every drive vector, belief and change of mind as it happens.',
    chips: 'Three.js · opponent modelling · co-evolution',
  },

  {
    key: 'hex',
    href: '/projects/hex/',
    label: 'Open Hex',
    kind: 'Game',
    tag: 'Playable · Owner sign-in',
    title: 'Hex',
    blurb:
      'Build a world, choose your rivals, and play for the frontier. An isometric hex conquest game with configurable maps and players, a reinforcement-learning lab, and a rule forge that turns your ideas into new game mechanics. Play a turn yourself, watch the AI compete, or let it learn through thousands of headless matches.',
    chips: 'turn-based conquest · PyTorch · custom rules · independent app',
    separateApp: true,
  },

  {
    key: 'marbler',
    href: '/projects/marbler/',
    label: 'Open Marbler',
    kind: 'Game',
    tag: 'Playable · WebGL',
    title: 'Marbler — a marble race built on luck',
    blurb:
      'Watch a field of marbles race down a machine generated for this race alone: spinners, cogs, trampolines, wrecking balls, black-hole transporters and lava. Every course is measured with thousands of simulated test drops so a marble makes it top to bottom in one clean attempt only about one time in twenty; fall in the lava and you start again from the top. Pick a favourite and see if luck is on its side.',
    chips: 'Rapier physics · Pixi · procedural courses · Monte Carlo design',
  },

  {
    key: 'field-study-8',
    href: '/projects/field-study-8/',
    label: 'Open Field Study №8',
    kind: 'Field Study №8',
    tag: 'Private · Working model',
    title: 'Private working model',
    blurb: 'Procurement analysis built from public records. Owner only.',
    chips: 'public records · private',
  },

  {
    key: 'field-study-9',
    href: '/projects/field-study-9/',
    label: 'Open Field Study №9',
    kind: 'Field Study №9',
    tag: 'Private · Briefing',
    title: 'Private briefing',
    blurb: 'Briefing built from public records. Owner only.',
    chips: 'public records · private',
  },
];
