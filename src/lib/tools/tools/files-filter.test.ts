import { describe, expect, it } from 'vitest';
import { FILE_TYPES, typePatterns } from './files-filter';

describe('file_list type', () => {
  it('filters nothing for any, a blank, or a word it does not know', () => {
    for (const raw of ['any', '', undefined, 'constructor', 'banana']) expect(typePatterns(raw), String(raw)).toBeNull();
  });
  it('matches by extension as well as mime type', () => {
    expect(typePatterns('pdf')).toEqual({ mime: ['application/pdf%'], name: ['%.pdf'] });
    for (const t of FILE_TYPES.filter((x) => x !== 'any')) expect(typePatterns(t)?.name.length, t).toBeGreaterThan(0);
  });
});
