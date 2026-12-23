/**
 * The site's bar as plain HTML, for a page with no Svelte in it.
 *
 * `SiteHeader` is the original. This says the same thing with less: home, the
 * way back to Projects, the project's name. It has no room menu and no jkai
 * cell, because both depend on who is looking and a static page cannot know.
 *
 * SR-Main adds it to the few bundles nobody maintains, as it serves them
 * (`BundleProfile.bar`). A project with a source tree of its own draws the same
 * markup itself and keeps a copy of `static-bar.css`.
 */
import css from './static-bar.css?raw';

const HOUSE =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="roof" d="M12 2 23 12H1z"/><path class="walls" d="M4 13h16v9h-5.5v-5.5h-5V22H4z"/></svg>';

const escape = (text: string) =>
  text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);

export function staticBar(name: string, href: string): string {
  // Not a <header> or a <nav>: a page's own rules for those would reach it.
  return (
    '<div class="srbar served" role="navigation" aria-label="Strange Ramblings">' +
    `<a class="srbar-home" href="/" aria-label="Home" title="Home">${HOUSE}</a>` +
    '<a class="srbar-back" href="/projects" title="Back to Projects"><span aria-hidden="true">←</span><span class="word">Projects</span></a>' +
    `<a class="srbar-name" href="${escape(href)}"><span>${escape(name)}</span></a>` +
    '</div>'
  );
}

/** `html` with the bar as the first thing in its body. A page without a body is left alone. */
export function withStaticBar(html: string, name: string, href: string): string {
  const body = /<body\b[^>]*>/i.exec(html);
  if (!body || html.includes('class="srbar')) return html;
  const at = body.index + body[0].length;
  return `${html.slice(0, at)}<style>${css}</style>${staticBar(name, href)}${html.slice(at)}`;
}
