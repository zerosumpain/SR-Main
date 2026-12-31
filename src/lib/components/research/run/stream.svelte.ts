/** The live stream of an Instant, Scan or Brief run, as state a page can read. */
import type { LiveState } from './view';

export class RunStream {
  summary = $state('');
  reasoning = $state('');
  log = $state<string[]>([]);
  leads = $state<LiveState['leads']>([]);
  sources = $state(0);

  /** `done` is called when the run finishes or fails, so the page reads it again. */
  open(id: string, done: () => void): () => void {
    const es = new EventSource(`/api/research/${id}/stream`);
    // The server replays what it has on every connect, tokens aside.
    es.onopen = () => (this.reasoning = '');
    es.onmessage = (ev) => {
      let msg: { type: string; message?: string; data?: Record<string, any> };
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      this.take(msg);
      if (msg.type === 'complete' || msg.type === 'error') {
        es.close();
        done();
      }
    };
    return () => es.close();
  }

  take(msg: { type: string; message?: string; data?: Record<string, any> }) {
    const d = msg.data;
    if (msg.type === 'log' && msg.message) this.log = [...this.log.slice(-60), msg.message];
    else if (msg.type === 'sources' && Array.isArray(d?.sources)) this.sources = d.sources.length;
    else if (msg.type === 'stats' && typeof d?.sourcesFound === 'number') this.sources = Math.max(this.sources, d.sourcesFound);
    else if (msg.type === 'token' && typeof d?.token === 'string') this.summary += d.token;
    else if (msg.type === 'reasoning' && typeof d?.token === 'string') this.reasoning += d.token;
    else if (msg.type === 'synthesis' && typeof d?.executive_summary === 'string') this.summary = d.executive_summary;
    else if (msg.type === 'lead' && d?.id) {
      const lead = { id: d.id, query: d.query, status: d.status, reason: d.reason };
      const i = this.leads.findIndex((l) => l.id === lead.id);
      this.leads = i < 0 ? [...this.leads, lead] : this.leads.with(i, lead);
    }
  }
}
