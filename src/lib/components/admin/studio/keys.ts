/** The studio's keyboard, heard on the studio itself and inside its previews. */
import { subject } from '$lib/design/inspect';
import type { Studio } from './studio.svelte';

/** Typing words, where a letter or an undo belongs to the field. */
const typing = (t: Element | null) =>
  !!t && (t.tagName === 'TEXTAREA' || (t as HTMLElement).isContentEditable || (t.tagName === 'INPUT' && !/^(range|color|checkbox|radio|button|file)$/.test((t as HTMLInputElement).type)));
/** Has its own use for the arrow keys. */
const arrows = (t: Element | null) => !!t?.closest?.('input, select, textarea, [role="slider"], [role="listbox"], [role="combobox"], [role="radiogroup"]');

/** What holds it, or the first thing in it that can be seen. */
function step(el: Element, up: boolean): Element | null {
  if (up) {
    const p = el.parentElement;
    return p && !/^(HTML|BODY)$/.test(p.tagName) ? p : null;
  }
  return [...el.children].find((c) => c.getClientRects().length) ?? null;
}

export function makeKeys(studio: Studio) {
  return (e: KeyboardEvent): void => {
    // A frame's elements come from another window, so no instanceof.
    const t = (e.target as Node | null)?.nodeType === 1 ? (e.target as Element) : null;
    const key = e.key.toLowerCase();
    const used = () => {
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    if (e.type === 'keyup') {
      if (key === 'b') studio.peek = false;
      return;
    }
    if (studio.finding || typing(t)) return;
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (key === 'z' || key === 'y')) {
      used();
      if (key === 'y' || e.shiftKey) studio.draft.redo();
      else studio.draft.undo();
      return;
    }
    // A letter in a list of choices goes to the choice that starts with it.
    if (e.ctrlKey || e.metaKey || e.altKey || t?.tagName === 'SELECT') return;
    if (key === '/') {
      used();
      studio.finding = true;
    } else if (key === 'b') {
      if (!e.repeat) studio.peek = true;
    } else if (key === 'p') {
      // The way in without a pointer: from the title, up and down reach the rest.
      const title = studio.doc?.querySelector('h1, h2');
      if (!title) return;
      used();
      studio.picking = true;
      studio.picked = subject(title);
      title.scrollIntoView({ block: 'nearest' });
    } else if (key === 's') {
      used();
      studio.section ??= 'looks';
      document.getElementById('studio-panel')?.focus();
    } else if (key === 'escape' && studio.picked) {
      used();
      studio.picked = null;
    } else if ((key === 'arrowup' || key === 'arrowdown') && studio.picked && !arrows(t)) {
      used();
      const next = step(studio.picked, key === 'arrowup');
      if (next) studio.picked = next;
    }
  };
}
