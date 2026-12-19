/**
 * @file src/model/automation.ts
 * @role Automation clip model, breakpoint curves (linear, hold, smooth), target descriptors, and deterministic envelope evaluator.
 * @publicAPI AutomationCurve, AutomationPoint, AutomationTarget, AutomationClipData, getAutomationTargetKey, getAutomationTargetRange, evaluateAutomationNormalized, denormalizeAutomationValue, normalizeAutomationValue, createAutomationClipId, createAutomationPointId
 */

export type AutomationCurve = 'linear' | 'hold' | 'smooth';

export interface AutomationPoint {
  id: string;
  /** Time offset in beats relative to the start of the automation clip */
  beat: number;
  /** Normalized value 0..1 */
  value: number;
  /** Interpolation curve from this point to the next point */
  curve: AutomationCurve;
}

export type AutomationTargetScope = 'channel' | 'mixer' | 'insert' | 'master';

export interface AutomationTarget {
  scope: AutomationTargetScope;
  /** Channel ID, mixer track index string, or 'master' */
  ownerId: string;
  /** Insert slot index (0 or 1) when scope === 'insert' */
  slotIndex?: 0 | 1;
  /** Parameter identifier */
  param: string;
  /** Human-readable display label */
  label: string;
  min: number;
  max: number;
  unit: string;
}

export interface AutomationClipData {
  id: string;
  name: string;
  color: string;
  target: AutomationTarget;
  /** Sorted breakpoints (beat 0 .. durationBeats) */
  points: AutomationPoint[];
}

export function getAutomationTargetKey(target: AutomationTarget): string {
  if (target.scope === 'insert') {
    return `insert:${target.ownerId}:${target.slotIndex ?? 0}:${target.param}`;
  }
  return `${target.scope}:${target.ownerId}:${target.param}`;
}

export function getAutomationTargetRange(
  scope: AutomationTargetScope,
  param: string
): { min: number; max: number; unit: string } {
  if (scope === 'master' && param === 'volume') return { min: 0, max: 1.4, unit: 'dB' };
  if (param === 'volume') return { min: 0, max: 1.4, unit: 'dB' };
  if (param === 'pan') return { min: -1, max: 1, unit: 'pan' };
  if (param === 'filterCutoff') return { min: 80, max: 18000, unit: 'Hz' };
  if (param === 'resonance') return { min: 0.2, max: 16, unit: '' };
  if (param === 'decay') return { min: 0.03, max: 2.0, unit: 's' };
  if (param === 'rootPitch') return { min: 24, max: 96, unit: 'st' };
  if (param === 'sendReverb' || param === 'sendDelay' || param === 'mix') {
    return { min: 0, max: 1, unit: '%' };
  }
  if (param === 'param1' || param === 'param2') {
    return { min: 0, max: 1, unit: '%' };
  }
  return { min: 0, max: 1, unit: '' };
}

export function normalizeAutomationValue(raw: number, target: Pick<AutomationTarget, 'min' | 'max'>): number {
  if (target.max <= target.min) return 0;
  return Math.max(0, Math.min(1, (raw - target.min) / (target.max - target.min)));
}

export function denormalizeAutomationValue(norm: number, target: Pick<AutomationTarget, 'min' | 'max'>): number {
  const clamped = Math.max(0, Math.min(1, norm));
  return target.min + clamped * (target.max - target.min);
}

/**
 * Evaluates an automation clip's normalized 0..1 value at a given relative beat offset.
 * Allocation-free and safe to call inside the audio lookahead scheduler.
 */
export function evaluateAutomationNormalized(
  points: AutomationPoint[],
  relBeat: number,
  durationBeats: number
): number {
  const len = points.length;
  if (len === 0) return 0.5;
  if (len === 1) return points[0].value;

  const safeDuration = Math.max(0.25, durationBeats);
  const beat = ((relBeat % safeDuration) + safeDuration) % safeDuration;

  if (beat <= points[0].beat) return points[0].value;
  if (beat >= points[len - 1].beat) return points[len - 1].value;

  // Binary search / fast linear scan for surrounding breakpoints
  for (let i = 0; i < len - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    if (beat >= a.beat && beat <= b.beat) {
      const span = b.beat - a.beat;
      if (span <= 0.00001) return b.value;
      const t = (beat - a.beat) / span;
      if (a.curve === 'hold') {
        return a.value;
      }
      if (a.curve === 'smooth') {
        // Hermite s-curve (smoothstep)
        const s = t * t * (3 - 2 * t);
        return a.value + (b.value - a.value) * s;
      }
      return a.value + (b.value - a.value) * t;
    }
  }
  return points[len - 1].value;
}

export function sortAutomationPoints(points: AutomationPoint[]): AutomationPoint[] {
  return [...points].sort((a, b) => a.beat - b.beat);
}

let autoClipCounter = 1;
export function createAutomationClipId(): string {
  return `auto_${Date.now().toString(36)}_${(autoClipCounter++).toString(36)}`;
}

let autoPointCounter = 1;
export function createAutomationPointId(): string {
  return `pt_${Date.now().toString(36)}_${(autoPointCounter++).toString(36)}`;
}
