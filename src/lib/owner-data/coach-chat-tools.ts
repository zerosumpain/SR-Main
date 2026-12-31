// The coach's tools for chat. Imported by ./chat-tools, which boot already loads.
import { register } from '$lib/tools/registry-internal';
import { coachLogTool, coachTool, coachWeightsTool, goalCheckTool, goalSetTool, goalsTool } from './coach.server';
import { ownerRead } from './owner-read';

const PLACES = ['foot', 'ankle', 'calf', 'knee', 'thigh', 'hip', 'back', 'shoulder', 'other'];
const shared = { category: 'Health Data', toolset: 'health', surfaces: ['chat', 'app'] as Array<'chat' | 'app'> };

register({
  ...shared,
  name: 'health_coach',
  description:
    "John's personal trainer: a frank verdict on what he has just done against what was asked for and against his target, how the plan has been redesigned round it, what to train today and why, what he may swap it for, today's strength work or his weights routine with the weight to try for each lift, what to look out for, the week, last week looked back on and the one thing to work on, every run he has on record and how each build-up ended, with the published study behind each reason and its link. Use this FIRST for \"should I train\", \"what should I do today\", \"I've only got 20 minutes\", \"I'm tired\", \"my knee hurts\", \"how was that run\", \"how was my week\", \"what's holding me back\". A verdict marked stern is meant to be: pass it on as plainly as it is written, first, and do not soften it or add praise it does not give. Be stern only where it is, and never about being ill, hurt or worn out. The rules behind it are fixed: explain it and work within it, and never ask him to do more than it does. Read-only.",
  parameters: { type: 'object', properties: {}, required: [] },
  effect: 'read',
  handler: ownerRead('health_coach', "The coach's answer for today (written by SR-Health)", () => coachTool(), '/health/coach'),
});

register({
  ...shared,
  name: 'health_coach_log',
  description:
    'Tell the coach something John has just said about his own body, and get back what it now advises. kind morning: how he feels today (energy, legs, pain, ill). kind after: how hard an outing was (effort, and the activityId health_coach gave). kind strength: a strength session done, with lifts when he says what he lifted. Only what he said, in his numbers or a plain reading of his words; never guess a figure he did not give, and leave the rest out. Set danger_sign when he reports chest pain, a faint, a racing or uneven heart, or breathlessness out of proportion: the coach then stops all training, and only he can lift that, on the page.',
  parameters: {
    type: 'object',
    properties: {
      kind: { type: 'string', enum: ['morning', 'after', 'strength'], description: 'Default morning.' },
      energy: { type: 'integer', minimum: 1, maximum: 5, description: '1 worn out, 5 full of it.' },
      legs: { type: 'integer', minimum: 1, maximum: 5, description: '1 heavy, 5 fresh.' },
      pain: { type: 'integer', minimum: 0, maximum: 10, description: '0 none, 10 the worst.' },
      place: { type: 'string', enum: PLACES, description: 'Where it hurts.' },
      limp: { type: 'boolean', description: 'It makes him limp, is swollen, or hurts at rest.' },
      ill: { type: 'string', enum: ['no', 'head', 'body'], description: 'head: a cold above the neck. body: a fever, a chest or aching all over.' },
      danger_sign: { type: 'boolean', description: 'Chest pain, a faint, a racing or uneven heart, or unusual breathlessness.' },
      effort: { type: 'integer', minimum: 1, maximum: 10, description: 'How hard an outing was.' },
      activityId: { type: 'string', description: 'For after: the outing, as health_coach gave it.' },
      minutes: { type: 'integer', minimum: 5, maximum: 300, description: 'For strength: how long.' },
      lifts: {
        type: 'array',
        description: 'For strength: each lift he gave you the weight, the count and what he had left for. Leave out any he did not.',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string', description: 'The lift, as health_coach gave it.' },
            kg: { type: 'number', description: 'Kilos, for one hand when the lift says each hand.' },
            reps: { type: 'integer', minimum: 1, maximum: 50, description: 'How many in the last set.' },
            left: { type: 'integer', minimum: 0, maximum: 3, description: 'How many more he could have done; 3 is three or more.' },
          },
          required: ['id', 'kg', 'reps', 'left'],
        },
      },
      note: { type: 'string', description: 'Anything else he said worth keeping, in his words.' },
      day: { type: 'string', description: 'YYYY-MM-DD, up to a week back. Default today.' },
    },
    required: [],
  },
  effect: 'mutate',
  confirm: 'never',
  handler: ownerRead('health_coach_log', 'Noted, and what the coach says now', (args) => coachLogTool(args), '/health/coach'),
});

register({
  ...shared,
  name: 'health_coach_weights',
  description:
    'Give John a proper weights routine, or take it away again. Only when he asks for one: it is never suggested to him unprompted. Real lifts for a gym or for dumbbells at home, two sessions that take turns, each lift with a swap, the weight to try next worked out from what he logged, and set round his running. Gives back the routine: read it to him as it is written and do not add lifts, sets or weights of your own.',
  parameters: {
    type: 'object',
    properties: {
      on: { type: 'boolean', description: 'false goes back to the short strength session. Default true.' },
      kit: { type: 'string', enum: ['gym', 'dumbbells'], description: 'What he will lift. Default his gym, or what he told the coach before.' },
      where: { type: 'string', description: 'The gym, if he names it, in his words.' },
    },
    required: [],
  },
  effect: 'mutate',
  confirm: 'never',
  handler: ownerRead('health_coach_weights', 'His weights routine, as the coach now has it', (args) => coachWeightsTool(args), '/health/coach#weights'),
});

register({
  ...shared,
  name: 'health_goals',
  description:
    "What John is aiming at (race times, VO₂max, weight, distance, sleep and the rest): where each stands, whether it will be met, what the latest outing did for it, what he could race today, and what is within reach in 4, 8 and 12 weeks. Use for \"am I on track\", \"what could I aim for\", \"how long until\". Read-only.",
  parameters: { type: 'object', properties: {}, required: [] },
  effect: 'read',
  handler: ownerRead('health_goals', 'His goals and what is within reach (written by SR-Health)', () => goalsTool(), '/health/goals'),
});

const GOAL = {
  type: 'object' as const,
  properties: {
    metric: { type: 'string', enum: ['race', 'vo2max', 'weight', 'bodyfat', 'km', 'minutes', 'climb', 'rhr', 'hrv', 'recovery', 'sleep', 'bed', 'steps', 'daylight'], description: 'km, minutes and climb are a week. bed is hours after midnight, so half past ten is -1.5.' },
    metres: { type: 'number', description: 'For a race: its distance in metres.' },
    target: { type: 'number', description: 'In the metric’s own unit: seconds for a race, kg, hours of sleep, km a week.' },
    due: { type: 'string', description: 'The day to do it by, YYYY-MM-DD.' },
    sport: { type: 'string', enum: ['any', 'run', 'trail_run', 'walk', 'hike', 'ride', 'mtb'], description: 'For km, minutes and climb.' },
    days: { type: 'integer', minimum: 2, maximum: 6, description: 'Training days a week. Default 4.' },
    long: { type: 'integer', minimum: 0, maximum: 6, description: 'The long one’s weekday, 0 for the first day of the week. Default 6.' },
    most: { type: 'integer', minimum: 60, maximum: 1200, description: 'The most minutes a week there is room for. Default 300.' },
  },
  required: ['metric', 'target', 'due'],
};

register({
  ...shared,
  name: 'health_goal_check',
  description: 'Whether a goal is realistic, before setting it: the chance of meeting it by that day, or why there is not time and the soonest day or the nearest target that would do. Saves nothing. Use whenever he floats a target or a date. Read-only.',
  parameters: GOAL,
  effect: 'read',
  handler: ownerRead('health_goal_check', 'Whether that goal would work (nothing saved)', (args) => goalCheckTool(args), '/health/goals'),
});

register({
  ...shared,
  name: 'health_goal_set',
  description: 'Set a goal John has asked for. Refused when there is not time for it, with what would do instead: tell him both and let him choose, and never pick for him. Changing or dropping one is done on the page.',
  parameters: GOAL,
  effect: 'mutate',
  confirm: 'light',
  handler: ownerRead('health_goal_set', 'The goal, as it was set', (args) => goalSetTool(args), '/health/goals'),
});
