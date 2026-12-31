/** One page, one key, however its address was written. */

const TRACKING = /^(utm_\w+|fbclid|gclid|dclid|gbraid|wbraid|msclkid|yclid|igshid|mc_cid|mc_eid|_ga|_gl|_hsenc|_hsmi|ref_src|ref_url|spm|cmpid|at_medium|at_campaign)$/i;

const ARXIV_ID = /^(\d{4}\.\d{4,5}|[a-z-]+(?:\.[A-Z]{2})?\/\d{7})(v\d+)?$/;

function arxivKey(id: string): string | null {
  const m = ARXIV_ID.exec(id.replace(/\.pdf$/i, ''));
  return m ? `arxiv:${m[1]}` : null;
}

function doiKey(doi: string): string {
  const d = doi.replace(/\/+$/, '').toLowerCase();
  const arxiv = /^10\.48550\/arxiv\.(.+)$/.exec(d);
  return (arxiv && arxivKey(arxiv[1])) || `doi:${d}`;
}

const decoded = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/** The stored key of a page. `drive:` keys and anything that is not a web address come back as given. */
export function documentKey(url: string): string {
  const raw = url.trim();
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return raw;
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return raw;

  const host = u.hostname.replace(/^www\./, '').replace(/\.$/, '');
  if (host === 'arxiv.org' || host === 'export.arxiv.org') {
    const m = /^\/(?:abs|pdf|html)\/(.+?)\/?$/.exec(u.pathname);
    const key = m && arxivKey(m[1]);
    if (key) return key;
  }
  if (host === 'doi.org' || host === 'dx.doi.org') {
    const doi = decoded(u.pathname.slice(1));
    if (doi.startsWith('10.')) return doiKey(doi);
  }
  // Publishers that carry the DOI in the path: /doi/10.x/y, /doi/abs/10.x/y.
  const inPath = /^\/doi\/(?:(?:abs|full|pdf|epdf)\/)?(10\.\d{4,9}\/.+)$/.exec(u.pathname);
  if (inPath) return doiKey(decoded(inPath[1]));

  const params = [...u.searchParams.entries()].filter(([k]) => !TRACKING.test(k));
  params.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const query = new URLSearchParams(params).toString();
  const path = u.pathname.replace(/\/+$/, '');
  // http and https are the same page.
  return `https://${host}${u.port ? `:${u.port}` : ''}${path}${query ? `?${query}` : ''}`;
}

/** Endings under which the next label is the organisation. Not the whole public suffix list: the ones met here. */
const SHARED_ENDINGS = new Set([
  'co.uk', 'org.uk', 'gov.uk', 'ac.uk', 'sch.uk', 'nhs.uk', 'police.uk', 'me.uk', 'ltd.uk', 'plc.uk', 'net.uk',
  'com.au', 'net.au', 'org.au', 'gov.au', 'edu.au', 'co.nz', 'org.nz', 'govt.nz', 'ac.nz',
  'co.za', 'org.za', 'co.jp', 'or.jp', 'ac.jp', 'go.jp', 'com.br', 'gov.br', 'com.cn', 'gov.cn',
  'co.in', 'gov.in', 'ac.in', 'com.sg', 'gov.sg', 'com.hk', 'gov.hk', 'co.kr', 'com.mx', 'gov.ie',
  'europa.eu', 'github.io', 'gitlab.io', 'blogspot.com', 'wordpress.com', 'substack.com', 'medium.com',
  'readthedocs.io', 'netlify.app', 'vercel.app', 'pages.dev', 'gov.scot', 'gov.wales',
]);

/** Who published it: the name the source gave, or else the registrable domain. */
export function publisherOf(url: string, given?: string): string {
  if (given?.trim()) return given.trim();
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase().replace(/^www\./, '').replace(/\.$/, '');
  } catch {
    return '';
  }
  if (/^[\d.]+$/.test(host) || host.startsWith('[')) return host;
  const labels = host.split('.');
  const keep = SHARED_ENDINGS.has(labels.slice(-2).join('.')) ? 3 : 2;
  return labels.slice(-keep).join('.');
}
