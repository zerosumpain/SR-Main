import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, it, expect } from 'vitest';

/**
 * The production app runs as `johnk`, who is in the `docker` and `sudo`
 * groups, so code somebody else wrote must never reach the host's shell. Every
 * command here goes through `docker exec`. The builder's host lane went on
 * 26 December 2026; this fails if one comes back.
 */
const code = readFileSync(join(process.cwd(), 'src/lib/jkai/sandbox.ts'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^\s*\/\/[^\n]*/gm, '');

describe('sandbox contained lane', () => {
  it('has no way to run on the host', () => {
    expect(code).not.toMatch(/HOST_?MODE/i);
    expect(code).not.toMatch(/\b(execFile|spawn)\b/);
  });

  it('starts every command it runs with docker', () => {
    const commands = [...code.matchAll(/execAsync\(\s*[`'"](\S+)/g)].map((m) => m[1]);
    expect(commands.length).toBeGreaterThan(4);
    expect(new Set(commands)).toEqual(new Set(['docker']));
  });
});
