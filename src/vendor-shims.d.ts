// `archiver` ships no bundled type declarations and we don't want to pull in
// @types/archiver just for the /api/files/download-zip endpoint. A minimal
// ambient declaration keeps svelte-check/tsc happy (the module is used as `any`).
declare module 'archiver';

// The browser PDF.js build is deliberately used for text-only extraction: its
// legacy Node build eagerly loads a native canvas module even when not rendering.
declare module 'pdfjs-dist/build/pdf.mjs';
