/** The site's own Vite settings, pointed at the quality worker alone. `npm test` never picks it up. */
import { fileURLToPath } from 'node:url';
import base from '../../vite.config';

export default {
  ...base,
  root: fileURLToPath(new URL('../..', import.meta.url)),
  test: {
    ...base.test,
    include: ['scripts/research-quality/worker.eval.ts'],
    pool: 'forks' as const,
    testTimeout: 60 * 60_000,
  },
};
