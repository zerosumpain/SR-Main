// Reading PayPal's activity for SR-Spend, through the API catalogue so the
// credential stays in Main's vault (as load.server.ts does for the bank).
//
// PayPal allows 31 days a request, and the catalogue caps a response at
// 100 KB. A range that comes back cut is halved until it fits; a full page is
// followed by the next. PayPal's own activity can lag by up to three hours.

import { callCatalogApi } from '$lib/tools/tools/apis';
import { fromPayPalDetail, type PayPalRow } from './paypal';
import { halveRange, sliceRange } from './truelayer';

const SLICE_DAYS = 31;
const PAGE_SIZE = 100;
const MAX_PAGES = 20;

export interface PayPalLoad {
  from: string;
  to: string;
  rows: PayPalRow[];
  warnings: string[];
  error: string | null;
}

export async function loadPayPal(window: { from: string; to: string }, call: typeof callCatalogApi = callCatalogApi): Promise<PayPalLoad> {
  const byId = new Map<string, PayPalRow>();
  const warnings: string[] = [];
  const queue = sliceRange(window.from, window.to, SLICE_DAYS);
  while (queue.length) {
    const r = queue.shift()!;
    for (let page = 1; page <= MAX_PAGES; page++) {
      const res = await call({
        api: 'paypal',
        path: '/v1/reporting/transactions',
        method: 'GET',
        query: { start_date: `${r.from}T00:00:00Z`, end_date: `${r.to}T23:59:59Z`, fields: 'all', page_size: PAGE_SIZE, page },
      });
      const data = (res.data ?? {}) as { status?: number; json?: unknown; truncated?: boolean };
      // Whole or not at all: a partial read would show gaps as payments never made.
      if (!res.success) return { ...window, rows: [], warnings, error: `PayPal could not be read: ${res.error ?? `HTTP ${data.status ?? '?'}`}` };
      if (data.truncated) {
        const halves = halveRange(r);
        if (halves) queue.unshift(...halves);
        else warnings.push(`PayPal: ${r.from} had more activity than one response holds; some is missing.`);
        break;
      }
      const json = (data.json ?? {}) as { transaction_details?: unknown; total_pages?: unknown };
      for (const d of Array.isArray(json.transaction_details) ? json.transaction_details : []) {
        const row = fromPayPalDetail(d as Record<string, unknown>);
        if (row) byId.set(row.id, row);
      }
      if (page >= (Number(json.total_pages) || 1)) break;
    }
  }
  return { ...window, rows: [...byId.values()].sort((a, b) => a.ts.localeCompare(b.ts)), warnings, error: null };
}
