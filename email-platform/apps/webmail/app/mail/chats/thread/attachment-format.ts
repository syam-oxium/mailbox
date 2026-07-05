/** Small pure formatters shared by the attachment render components (file card, lightbox, voice player). */

/** Human-readable byte size, e.g. 2.4 MB. */
export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / 1024 ** i;
  const str = i === 0 ? String(value) : value.toFixed(value < 10 ? 1 : 0);
  return `${str.replace(/\.0$/, '')} ${units[i]}`;
}

/** Playback duration as m:ss (rounds up so a 0.4s clip still shows 0:01). */
export function formatDuration(ms: number | undefined): string {
  const total = Math.max(0, Math.ceil((ms ?? 0) / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}
