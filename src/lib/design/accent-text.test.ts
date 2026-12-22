// The accent is a mark, not an ink: as words it is 3.5:1 on paper. Words set in
// orange use --accent-text, which reads in both themes. This reads the source,
// so a new one fails here rather than in someone's eyes.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/** Files with their own owner or their own ground; each still to be moved. */
const LEFT_ALONE = [
  /^src\/(routes|lib|lib\/components)\/now\//,
  /^src\/(routes|lib|lib\/components)\/games\//,
  /^src\/lib\/components\/admin\/studio\//,
  // On the ink bar, where the accent itself is the readable one.
  /^src\/lib\/components\/admin\/AdminTopNav\.svelte$/,
];

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    return e.isDirectory() ? files(path) : /\.(svelte|css)$/.test(e.name) ? [path] : [];
  });
}

describe('orange words', () => {
  it('are set in --accent-text, never in --accent', () => {
    const wrong = files('src')
      .filter((f) => !LEFT_ALONE.some((re) => re.test(f)))
      .flatMap((f) =>
        readFileSync(f, 'utf8')
          .split('\n')
          .flatMap((line, i) => (/(?<![\w-])color:\s*var\(--accent[,)]/.test(line) ? [`${f}:${i + 1}`] : [])),
      );
    expect(wrong).toEqual([]);
  });
});
