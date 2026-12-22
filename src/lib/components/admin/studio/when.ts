/** "Tue 22 Dec, 00:25", or the words for a design that was never saved. */
export const when = (iso?: string) =>
  iso && !iso.startsWith('1970')
    ? new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    : 'The original design';
