<script lang="ts" module>
  // The studio's own line icons, on one 20px grid.
  export const ICONS = {
    looks: 'M3 4h14v12H3zM3 8h14M7 12h6',
    colour: 'M10 3c3 4 5 6 5 9a5 5 0 0 1-10 0c0-3 2-5 5-9z',
    posters: 'M3 3h8v9H3zM11 3h6v5h-6M3 12v5h14V8M11 12v5',
    type: 'M4 6V4h12v2M10 4v12M8 16h4',
    shape: 'M4 16V9a5 5 0 0 1 5-5h7M16 8v8H8',
    space: 'M3 4v12M17 4v12M6 10h8M8 7.5 5.5 10 8 12.5M12 7.5l2.5 2.5-2.5 2.5',
    finish: 'M3 13c2-4 4-4 6 0s4 4 8-3M3 7h5M12 16h5',
    layout: 'M3 4h14v12H3zM8 4v12M8 10h9',
    check: 'm4 10 4 4 8-9',
    history: 'M4 6v4h4M4.5 10a6 6 0 1 0 2-4.5L4 8M10 7v3.5l2.5 1.5',
    all: 'M4 5h12M4 10h12M4 15h12',
    computer: 'M3 4h14v9H3zM7 16h6',
    tablet: 'M5 3h10v14H5zM9 15h2',
    phone: 'M7 3h6v14H7zM9.5 15h1',
    undo: 'M7 5 3.5 8.5 7 12M4 8.5h7.5a4 4 0 0 1 0 8H9',
    redo: 'm13 5 3.5 3.5L13 12M16 8.5H8.5a4 4 0 0 0 0 8H11',
    search: 'M9 4a5 5 0 1 0 0 10A5 5 0 0 0 9 4zM13 13l4 4',
    pick: 'M5 4l10 5-4.5 1.5L9 15z',
    more: 'M5 10h.01M10 10h.01M15 10h.01',
    down: 'm6 8 4 4 4-4',
  } as const;
  export type IconName = keyof typeof ICONS;
</script>

<script lang="ts">
  let { name, size = 18 }: { name: IconName; size?: number } = $props();
</script>

<svg viewBox="0 0 20 20" width={size} height={size} aria-hidden="true"><path d={ICONS[name]} class:dots={name === 'more'} /></svg>

<style>
  svg {
    display: block;
    flex: none;
  }
  path {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .dots {
    stroke-width: 2.6;
  }
</style>
