/** Which code does which step. The `research-steps` heartbeat loads this and hands it to `drain`. */
import type { StepHandler } from '../drain.server';
import type { StepKind } from '../types';
import { checkClaim } from '../check.server';
import { connectRun } from '../links.server';
import { checkPage } from '../watch.server';
import { challenge } from './challenge.server';
import { compare } from './compare.server';
import { extract } from './extract.server';
import { look } from './look.server';
import { plan } from './plan.server';
import { read } from './read.server';
import { settle } from './settle.server';
import { write } from './write.server';

export const HANDLERS: Record<StepKind, StepHandler> = {
  plan,
  look,
  read,
  extract,
  compare,
  challenge,
  write,
  connect: connectRun,
  settle,
  'check-page': checkPage,
  // Loaded when something is to be made: drawing and voices are a lot to carry, and a fault there must not stop research.
  make: async (ctx) => (await import('../make.server')).makeArtefact(ctx),
  'check-claim': checkClaim,
};
