import type { CapabilityEntry } from '../types';

// Building things: one-page apps, changes asked for on the queue, and the blog.
// One row per registered toolset; `manifest.test.ts` keeps rows and registry in step.

export const BUILDING_ENTRIES: CapabilityEntry[] = [
  {
    id: 'builds',
    title: 'One-page apps',
    blurb: 'Publish a page jkai wrote itself — an app, report or dashboard in one HTML file, live at /projects/<name>/ at once. Anything bigger is asked for on the Claude Code queue (develop_commission)',
    app: 'main',
    repo: 'SR-Main',
    status: 'live',
    toolsets: ['builds'],
    tools: ['publish_page'],
    keywords: [String.raw`build|app|deploy|publish\s*app|scaffold|create\s*app|publish\s+(?:this|the|a|my|it)?\s*(?:page|report|analysis|dashboard)`],
    pages: ['/projects'],
    memberSafe: false,
  },
  {
    id: 'develop',
    title: 'Asking for a change to the site',
    blurb: 'Ask for a change to the site or one of its apps, or a new small app, from chat — show the card (develop_quote), put it on the Claude Code queue (develop_commission, confirmed in a browser or on the phone with Face ID), start it at once if he wants it now, and follow it (develop_status). It comes back as a pull request to test',
    app: 'main',
    repo: 'SR-Main',
    status: 'live',
    toolsets: ['develop'],
    tools: ['develop_quote', 'develop_commission', 'develop_status'],
    keywords: [String.raw`\bcommission(?:ed|ing)?\s+(?:a\s+|the\s+|this\s+)?(?:build|feature|change)|\b(?:jkai\/)?develop(?:ment)?\s+(?:delivery|deliveries|feature|status)|\/jkai\/develop|\bdeliver(?:y|ies)\b.*\b(?:stage|status|pr|pull\s+request)|\b(?:change|feature|fix)\s+(?:to|on|for)\s+(?:the\s+)?(?:site|strangeramblings)|\b(?:claude|site)\s*(?:code\s+)?queue\b`],
    pages: ['/releases/work', '/releases/ideas'],
    memberSafe: false,
  },
  {
    id: 'blog',
    title: 'The blog',
    blurb: 'Blog post management — list, create, update, publish/unpublish',
    app: 'main',
    repo: 'SR-Main',
    status: 'live',
    toolsets: ['blog'],
    tools: ['blog_list', 'blog_get', 'blog_create', 'blog_update', 'blog_unpublish'],
    keywords: [String.raw`blog|post|draft|publish|article|write\s+about`],
    pages: ['/blog'],
    memberSafe: false,
  },
];
