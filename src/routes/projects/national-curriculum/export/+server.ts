import { error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireProjectPublic } from '$lib/projects/guard';
import { dataset as ds } from '$lib/curriculum/dataset.server';
import { exportRows, filterSearch, filterStatements, parseFilters, strandById, subStrandById, toCsv, URI_BASE } from '$lib/curriculum/query';

// The explorer's current view as a file: the same filters the page reads from
// the URL, applied to the whole result (not just the first page). CSV is one
// row per statement; JSON carries the full records with the release and its
// attribution alongside, as the licence asks.
export const GET: RequestHandler = async (event) => {
  const { authedPrivate, viaShare } = await requireProjectPublic('national-curriculum', event);
  const format = event.url.searchParams.get('format') ?? 'csv';
  if (format !== 'csv' && format !== 'json') error(400, 'format must be csv or json');

  const filters = parseFilters(event.url.searchParams, ds);
  const statements = filterStatements(ds, filters);
  const name = ['national-curriculum-2028', filters.subject, filters.ks ?? filters.year, filters.q ? 'search' : null].filter(Boolean).join('-');
  const headers = {
    'cache-control': authedPrivate || viaShare ? 'private, no-store' : 'public, max-age=0, s-maxage=600',
    'content-disposition': `attachment; filename="${name}.${format}"`,
  };

  if (format === 'csv') {
    return new Response('﻿' + toCsv(exportRows(ds, statements)), {
      headers: { ...headers, 'content-type': 'text/csv; charset=utf-8' },
    });
  }

  const body = {
    release: ds.release,
    query: filterSearch(filters).slice(1),
    count: statements.length,
    statements: statements.map((st) => {
      const strand = strandById(ds).get(st.strand);
      return {
        uri: URI_BASE + st.id,
        ...st,
        subjects: strand?.subjects ?? [],
        strandName: strand?.name ?? null,
        subStrandName: st.subStrand ? (subStrandById(ds).get(st.subStrand)?.name ?? null) : null,
      };
    }),
  };
  return new Response(JSON.stringify(body, null, 1), {
    headers: { ...headers, 'content-type': 'application/json; charset=utf-8' },
  });
};
