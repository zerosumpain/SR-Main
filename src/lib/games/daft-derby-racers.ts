// Daft Derby's racers: who they are and what they do, in the words the TV and
// the phones show. The powers themselves are in ./daft-derby-race.
//
// Names, words and drawings are our own. How a power works is a rule of the
// game; the running order of these is by kind, not strength.

export interface RacerInfo {
  name: string;
  /** What it does, said by the racer. One or two short sentences. */
  power: string;
  /** Shouted on the TV when it happens. */
  shout: string;
}

export const RACERS = {
  treacle: { name: 'Auntie Treacle', power: 'Everyone else moves 1 less when they roll.', shout: 'Sticky!' },
  nearly: { name: 'Captain Nearly', power: 'I move 1 extra for every racer ahead of me, up to 3.', shout: 'Catching up!' },
  swift: { name: 'Lord Swift', power: 'I move 2 extra. If I start alone in the lead, I stop to admire myself.', shout: 'Look at me!' },
  brian: { name: 'Cheery Brian', power: 'Anyone starting on my space moves 1 extra. So do I.', shout: 'You can do it!' },
  harriet: { name: 'Hot Air Harriet', power: 'I move 3 extra before halfway, and 1 less after it.', shout: 'Up, up and away!' },
  sid: { name: 'Sleepy Sid', power: 'I move 1 less. If I have not reached halfway when the race ends, I get 3 points.', shout: 'Zzzzz' },
  fudge: { name: 'Professor Fudge', power: 'If I roll a 1 or a 2, it counts as a 4.', shout: 'Eureka!' },
  edna: { name: 'Steady Edna', power: 'I can walk 5 instead of rolling.', shout: 'Steady on!' },
  nigel: { name: 'Cheeky Nigel', power: 'I can roll again, up to twice.', shout: 'That did not count!' },
  nan: { name: 'Rocket Nan', power: 'I can double my roll. If I do, I fall over at the end of it.', shout: 'Whoosh!' },
  sue: { name: 'Swap Shop Sue', power: 'Instead of rolling, I can swap places with anyone.', shout: 'Swapsies!' },
  doug: { name: 'Digger Doug', power: 'If nobody is within 1 space of me, I can tunnel 6 instead of rolling.', shout: 'Mind the hole!' },
  lil: { name: 'Last-Minute Lil', power: 'When I am last, my roll counts double.', shout: 'Panic!' },
  pam: { name: 'Pom-Pom Pam', power: 'When my turn starts, whoever is last moves 2, and I move 1.', shout: 'Give me an L!' },
  mog: { name: 'Mystic Mog', power: 'Before I roll, I can pull any racer to my space.', shout: 'Come to me…' },
  dave: { name: 'Disco Dave', power: 'When my turn starts, everyone steps 1 towards me. I move 1 extra for each racer on my space.', shout: 'Everybody dance!' },
  drizzle: { name: 'Little Drizzle', power: 'If I start my turn last and on my own, I get a point.', shout: 'Aww!' },
  jean: { name: 'Jealous Jean', power: 'When my turn starts, whoever is in the lead falls over.', shout: 'Oh, did I do that?' },
  skin: { name: 'Banana Skin', power: 'Anyone who goes past me falls over.', shout: 'Mind out!' },
  kev: { name: 'Kicking Kev', power: 'Anyone I go past goes back 2.', shout: 'Oof!' },
  elbows: { name: 'Granny Elbows', power: 'Anyone who shares my space falls over.', shout: 'That is my spot!' },
  gob: { name: 'Big Gob', power: 'If I stop on a space with exactly one other racer, I swallow them. They are out of the race.', shout: 'Gulp!' },
  bulk: { name: 'Baby Bulk', power: 'I move 1 extra, and nobody can share my space. They are bumped back.', shout: 'NO!' },
  lionel: { name: 'Leapfrog Lionel', power: 'Spaces with racers on them do not count when I move.', shout: 'Boing!' },
  clive: { name: 'Clingy Clive', power: 'When somebody rolls and sets off from my space, I go with them.', shout: 'Wait for me!' },
  jeeves: { name: 'Jeeves the Yes-Man', power: 'When somebody else rolls a 6, I move 2.', shout: 'Splendid roll!' },
  worm: { name: 'The Smug Worm', power: 'When somebody else rolls a 1, they stay put and I move 1.', shout: 'Tee hee!' },
  simon: { name: 'Soppy Simon', power: 'When a racer stops and makes a pair on a space, I move 1.', shout: 'Lovely!' },
  neville: { name: 'Nosy Neville', power: "When somebody else's power happens, I move 1.", shout: 'What was that?' },
  hector: { name: 'Heckling Hector', power: 'When somebody ends their turn within 1 space of where they began, I move 2.', shout: 'Rubbish!' },
  ruth: { name: 'Rules Ruth', power: 'Everyone else must land exactly on the finish. Too many, and they stay put.', shout: 'Section four!' },
} as const satisfies Record<string, RacerInfo>;

export type RacerId = keyof typeof RACERS;
export const RACER_IDS = Object.keys(RACERS) as RacerId[];
