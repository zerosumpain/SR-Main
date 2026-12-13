<script lang="ts">
  // A layout drawn small: its regions in their places (contents, main, notes,
  // filters, figures), and inside the main area a hint of how sections flow.
  // Drawn from the layout's own definition, so it can never disagree with it.
  interface Props {
    rows: string[][];
    weights: number[];
    flow: string;
    width?: number;
  }
  let { rows, weights, flow, width = 132 }: Props = $props();
  /** Every thumbnail is drawn this tall, so a row of them lines up. */
  const height = $derived(Math.round(width * 0.66));

  const H: Record<string, number> = { tools: 7, summary: 9, nav: 8, main: 40, aside: 10 };
  const pad = 4;
  const gap = 3;

  const cells = $derived.by(() => {
    const total = weights.reduce((a, b) => a + b, 0);
    const inner = width - pad * 2 - gap * (weights.length - 1);
    const xs: number[] = [];
    let x = pad;
    for (const w of weights) {
      xs.push(x);
      x += (w / total) * inner + gap;
    }
    const ws = weights.map((w) => (w / total) * inner);
    const out: { region: string; x: number; y: number; w: number; h: number }[] = [];
    let y = pad;
    for (const row of rows) {
      // A row's height: its tallest region; a multi-column row is the body.
      const h = row.length > 1 ? H.main : (H[row[0]] ?? 10);
      let c = 0;
      while (c < row.length) {
        let span = 1;
        while (c + span < row.length && row[c + span] === row[c]) span++;
        const above = out.find((o) => o.region === row[c] && Math.abs(o.x - xs[c]) < 0.5 && Math.abs(o.y + o.h + gap - y) < 0.5);
        if (above) above.h += h + gap;
        else out.push({ region: row[c], x: xs[c], y, w: ws.slice(c, c + span).reduce((a, b) => a + b, 0) + gap * (span - 1), h });
        c += span;
      }
      y += h + gap;
    }
    // Squeeze the natural drawing to the common height.
    const natural = y - gap + pad;
    const k = (height - pad * 2) / (natural - pad * 2);
    for (const o of out) {
      o.y = pad + (o.y - pad) * k;
      o.h = o.h * k;
    }
    return { out };
  });

  /** Little marks inside main that show how its sections flow. */
  function marks(m: { x: number; y: number; w: number; h: number }) {
    const r: { x: number; y: number; w: number; h: number }[] = [];
    const ix = m.x + 3;
    const iy = m.y + 3;
    const iw = m.w - 6;
    const ih = m.h - 6;
    const grid = (cols: number, rowsN: number) => {
      const cw = (iw - (cols - 1) * 2) / cols;
      const rh = (ih - (rowsN - 1) * 2) / rowsN;
      for (let a = 0; a < rowsN; a++) for (let b = 0; b < cols; b++) r.push({ x: ix + b * (cw + 2), y: iy + a * (rh + 2), w: cw, h: rh });
    };
    switch (flow) {
      case 'tiles':
        grid(3, 2);
        break;
      case 'lanes':
        grid(4, 1);
        break;
      case 'compare':
        grid(3, 1);
        break;
      case 'feature':
        r.push({ x: ix, y: iy, w: iw * 0.62, h: ih * 0.6 });
        r.push({ x: ix + iw * 0.62 + 2, y: iy, w: iw * 0.38 - 2, h: ih * 0.29 });
        r.push({ x: ix + iw * 0.62 + 2, y: iy + ih * 0.31, w: iw * 0.38 - 2, h: ih * 0.29 });
        for (let b = 0; b < 3; b++) r.push({ x: ix + b * ((iw + 2) / 3), y: iy + ih * 0.64, w: (iw - 4) / 3, h: ih * 0.36 });
        break;
      case 'spine':
        r.push({ x: ix + 2, y: iy, w: 1.5, h: ih });
        for (let a = 0; a < 3; a++) r.push({ x: ix + 7, y: iy + a * (ih / 3), w: iw - 9, h: ih / 3 - 3 });
        break;
      case 'alternate':
        for (let a = 0; a < 3; a++) r.push({ x: a % 2 ? ix + iw * 0.45 : ix, y: iy + a * (ih / 3), w: iw * 0.55, h: ih / 3 - 3 });
        break;
      default:
        for (let a = 0; a < 4; a++) r.push({ x: ix, y: iy + a * (ih / 4), w: a % 2 ? iw * 0.8 : iw, h: ih / 4 - 3 });
    }
    return r;
  }
</script>

<svg viewBox="0 0 {width} {height}" role="presentation">
  <rect x="0" y="0" width={width} height={height} class="page" />
  {#each cells.out as c, i (i)}
    <rect x={c.x} y={c.y} width={c.w} height={c.h} class="r-{c.region}" />
    {#if c.region === 'main'}
      {#each marks(c) as m, j (j)}<rect x={m.x} y={m.y} width={Math.max(0, m.w)} height={Math.max(0, m.h)} class="mark" />{/each}
    {/if}
  {/each}
</svg>

<style>
  svg {
    display: block;
    width: 100%;
    height: auto;
  }
  .page {
    fill: var(--surface-card);
    stroke: var(--line-strong);
    stroke-width: 1;
  }
  .r-main {
    fill: var(--bg);
  }
  .r-nav,
  .r-aside {
    fill: var(--accent-tint-20);
  }
  .r-tools,
  .r-summary {
    fill: var(--accent-ink-tint-22);
  }
  .mark {
    fill: var(--text-ghost);
  }
</style>
