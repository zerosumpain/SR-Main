// What the TV says about each party game, and the choices its lobby offers
// before Start. Values are what the game's own `createRoom` reads from its
// options (Boggle: `size`, `seconds`, and the `difficulty` every game takes).

export interface TvOption {
  key: string;
  label: string;
  fallback: string | number;
  choices: { value: string | number; label: string }[];
}

export const DIFFICULTY: TvOption = {
  key: 'difficulty',
  label: 'Difficulty',
  fallback: 'medium',
  choices: [
    { value: 'easy', label: 'Easy' },
    { value: 'medium', label: 'Medium' },
    { value: 'hard', label: 'Hard' },
  ],
};

export const GAME_OPTIONS: Record<string, TvOption[]> = {
  boggle: [
    {
      key: 'size',
      label: 'Board',
      fallback: 4,
      choices: [
        { value: 4, label: '4 × 4' },
        { value: 5, label: '5 × 5' },
        { value: 6, label: '6 × 6' },
      ],
    },
    {
      key: 'seconds',
      label: 'Time',
      fallback: 120,
      choices: [
        { value: 90, label: '90 s' },
        { value: 120, label: '2 min' },
        { value: 180, label: '3 min' },
      ],
    },
    DIFFICULTY,
  ],
};

export const GAME_OPTIONS_MORE: Record<string, TvOption[]> = {
  'quiz-night': [
    {
      key: 'topic',
      label: 'Topic',
      fallback: '',
      choices: [
        { value: '', label: 'Anything' },
        { value: 'Trains and railways', label: 'Trains' },
        { value: 'Food and cooking', label: 'Food' },
        { value: 'Films and TV', label: 'Films & TV' },
        { value: 'The North East of England', label: 'The North East' },
        { value: 'Animals', label: 'Animals' },
        { value: 'Sport', label: 'Sport' },
        { value: 'Music', label: 'Music' },
      ],
    },
    {
      key: 'audience',
      label: 'Who is playing',
      fallback: 'family',
      choices: [
        { value: 'kids', label: 'Kids' },
        { value: 'family', label: 'Family' },
        { value: 'adults', label: 'Grown-ups' },
      ],
    },
    DIFFICULTY,
  ],
  codenames: [DIFFICULTY],
  azul: [],
  'snap-happy': [DIFFICULTY],
  'iron-roads': [],
  'daft-derby': [{ key: 'races', label: 'Races', fallback: 4, choices: [{ value: 2, label: 'Two (short)' }, { value: 4, label: 'Four' }] }],
  'draw-guess': [
    {
      key: 'seconds',
      label: 'Time to draw',
      fallback: 80,
      choices: [
        { value: 60, label: '60 s' },
        { value: 80, label: '80 s' },
        { value: 100, label: '100 s' },
      ],
    },
    {
      key: 'turnsEach',
      label: 'Turns each',
      fallback: 1,
      choices: [
        { value: 1, label: 'One' },
        { value: 2, label: 'Two' },
      ],
    },
    { ...DIFFICULTY, label: 'Words' },
  ],
  'biscuit-raid': [{ ...DIFFICULTY, label: 'Time to choose', choices: [{ value: 'easy', label: 'Relaxed' }, { value: 'medium', label: 'Normal' }, { value: 'hard', label: 'Brisk' }] }],
  'biscuit-tower': [{ ...DIFFICULTY, label: 'Crane speed', choices: [{ value: 'easy', label: 'Gentle' }, { value: 'medium', label: 'Brisk' }, { value: 'hard', label: 'Wild' }] }],
};
Object.assign(GAME_OPTIONS, GAME_OPTIONS_MORE);

/** Options a game always gets from the TV, whatever the lobby shows (Azul: the TV is its table). */
export const GAME_FIXED: Record<string, Record<string, string | number>> = {
  azul: { table: 'tv' },
};

export const GAME_BLURBS: Record<string, string> = {
  'quiz-night': 'jkai writes ten questions on a topic. Answer on your phone; quicker is worth more.',
  codenames: 'Two teams, one spymaster each. Give one-word clues to find your agents on the TV.',
  'snap-happy': 'The TV flicks through pictures. Snap on your phone when the target shows — and not a moment before.',
  'daft-derby': 'Pick a team of very odd racers, then roll. Every one of them cheats in its own way.',
  'iron-roads': 'Build railways across the North East from Darlington. Your secret routes stay on your phone.',
  'biscuit-tower': 'Take turns dropping biscuits, mugs and the teapot from a swinging crane. Topple it and the round ends.',
  'draw-guess': 'Draw on your phone and watch it appear here. Everyone else types guesses, fast.',
  'biscuit-raid': 'You are mice in the larder. Creep on for more crumbs, or run home before trouble strikes twice.',
  azul: 'Draft coloured tiles and build the wall. Two to four players, the board on the TV.',
  boggle: 'Trace words on your phone through touching letters. Find the Kelly word for double.',
};

/** A game's lobby options before anybody changes them. */
export function defaultOptions(game: string): Record<string, string | number> {
  return { ...Object.fromEntries((GAME_OPTIONS[game] ?? []).map((o) => [o.key, o.fallback])), ...(GAME_FIXED[game] ?? {}) };
}

/** The menu's order: what a room of people is likeliest to want first. A game not named here goes last. */
const MENU_ORDER = ['daft-derby', 'draw-guess', 'biscuit-raid', 'quiz-night', 'boggle', 'codenames', 'snap-happy', 'biscuit-tower', 'azul', 'iron-roads'];

export function menuGames<G extends { id: string }>(games: readonly G[]): G[] {
  const at = (id: string) => (MENU_ORDER.includes(id) ? MENU_ORDER.indexOf(id) : MENU_ORDER.length);
  return [...games].sort((a, b) => at(a.id) - at(b.id));
}
