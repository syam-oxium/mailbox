/**
 * Presentation helpers shared by admin surfaces (user/org avatars, friendly names).
 */

const AVATAR_CLASSES = [
  'bg-chart-1/30 text-foreground',
  'bg-chart-2/30 text-foreground',
  'bg-chart-3/30 text-foreground',
  'bg-chart-4/30 text-foreground',
  'bg-chart-5/30 text-foreground',
] as const;

/** Deterministic warm-pastel avatar tint from any seed. */
export function avatarClass(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR_CLASSES[hash % AVATAR_CLASSES.length]!;
}

/** A friendly display name derived from an email address (or pass-through for plain names). */
export function displayName(from: string): string {
  const trimmed = from.trim();
  const local = trimmed.includes('@') ? trimmed.split('@')[0]! : trimmed;
  const words = local.split(/[.\-_+]+/).filter(Boolean);
  if (words.length === 0) return trimmed;
  return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

/** 1–2 letter initials for an avatar fallback. */
export function initials(from: string): string {
  const name = displayName(from);
  const parts = name.split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0]![0]! + parts[1]![0]! : name.slice(0, 2);
  return letters.toUpperCase();
}
