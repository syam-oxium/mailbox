/**
 * SYS-REP-003 — Documented IP warming plan (multi-week ramp) before volume.
 */
import { ValidationError } from '@email-platform/domain-core';

export interface WarmingDay {
  day: number;
  maxVolume: number;
}

/**
 * Generate a warming ramp that grows daily volume from `startVolume` toward
 * `targetVolume` over `days`, capped each day by a growth factor.
 */
export function generateWarmingPlan(
  startVolume: number,
  targetVolume: number,
  days: number,
  growthFactor = 1.4,
): WarmingDay[] {
  if (startVolume <= 0 || targetVolume < startVolume) {
    throw new ValidationError('invalid warming volumes');
  }
  if (days < 1) throw new ValidationError('warming needs at least one day');

  const plan: WarmingDay[] = [];
  let volume = startVolume;
  for (let day = 1; day <= days; day += 1) {
    plan.push({ day, maxVolume: Math.min(Math.round(volume), targetVolume) });
    volume *= growthFactor;
  }
  // Ensure the final day reaches the target.
  plan[plan.length - 1] = { day: days, maxVolume: targetVolume };
  return plan;
}

/** Whether a proposed send volume is within the warming cap for a given day. */
export function withinWarmingCap(plan: WarmingDay[], day: number, volume: number): boolean {
  const entry = plan.find((p) => p.day === day);
  if (!entry) return false;
  return volume <= entry.maxVolume;
}
