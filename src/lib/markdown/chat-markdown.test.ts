import { describe, expect, it } from 'vitest';
import { renderMarkdown } from './ChatMarkdown.svelte';

describe('line breaks in a message', () => {
  it('keeps every break that has words after it, and makes doubled ones one', () => {
    expect(renderMarkdown('One\nTwo\nThree').match(/<br/g)).toHaveLength(2);
    expect(renderMarkdown('One<br><br>Two').match(/<br/g)).toHaveLength(1);
  });
});
