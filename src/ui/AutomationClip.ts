/**
 * @file src/ui/AutomationClip.ts
 * @role Pure SVG geometry, curve path builder (linear, hold, smooth), and value formatting/parsing helpers for automation clips.
 * @publicAPI buildAutomationSvgPath, buildAutomationFillPath, formatAutomationValue, parseAutomationInput
 */

import {
  AutomationPoint,
  AutomationTarget,
  denormalizeAutomationValue,
  normalizeAutomationValue,
} from '../model/automation';

/**
 * Generates an SVG path string representing breakpoints across `[0..width] x [0..height]`
 * with per-segment curve modes (`linear`, `hold`, `smooth` Hermite s-curve).
 */
export function buildAutomationSvgPath(
  points: AutomationPoint[],
  durationBeats: number,
  width: number,
  height: number
): string {
  if (points.length === 0 || width <= 0 || height <= 0) return '';
  const safeDur = Math.max(0.25, durationBeats);
  const padY = 4;
  const usableH = Math.max(2, height - padY * 2);

  const toX = (beat: number) => Math.max(0, Math.min(width, (beat / safeDur) * width));
  const toY = (val: number) => padY + (1 - Math.max(0, Math.min(1, val))) * usableH;

  let d = `M ${toX(0).toFixed(1)} ${toY(points[0].value).toFixed(1)}`;
  d += ` L ${toX(points[0].beat).toFixed(1)} ${toY(points[0].value).toFixed(1)}`;

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const x1 = toX(a.beat);
    const y1 = toY(a.value);
    const x2 = toX(b.beat);
    const y2 = toY(b.value);

    if (a.curve === 'hold') {
      d += ` L ${x2.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`;
    } else if (a.curve === 'smooth') {
      const midX = (x1 + x2) / 2;
      d += ` C ${midX.toFixed(1)} ${y1.toFixed(1)}, ${midX.toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`;
    } else {
      d += ` L ${x2.toFixed(1)} ${y2.toFixed(1)}`;
    }
  }

  const last = points[points.length - 1];
  d += ` L ${width.toFixed(1)} ${toY(last.value).toFixed(1)}`;
  return d;
}

export function buildAutomationFillPath(
  points: AutomationPoint[],
  durationBeats: number,
  width: number,
  height: number
): string {
  const stroke = buildAutomationSvgPath(points, durationBeats, width, height);
  if (!stroke) return '';
  return `${stroke} L ${width.toFixed(1)} ${height.toFixed(1)} L 0 ${height.toFixed(1)} Z`;
}

export function formatAutomationValue(norm: number, target: AutomationTarget): string {
  const raw =
    target.param === 'filterCutoff'
      ? target.min * Math.pow(target.max / Math.max(1, target.min), norm)
      : denormalizeAutomationValue(norm, target);

  if (target.unit === 'dB') {
    if (raw <= 0.001) return '-∞ dB';
    const db = 20 * Math.log10(raw);
    return `${db >= 0 ? '+' : ''}${db.toFixed(1)} dB`;
  }
  if (target.unit === 'Hz') {
    return raw >= 1000 ? `${(raw / 1000).toFixed(2)} kHz` : `${Math.round(raw)} Hz`;
  }
  if (target.unit === '%') {
    return `${Math.round(raw * 100)}%`;
  }
  if (target.unit === 'pan') {
    if (Math.abs(raw) < 0.02) return 'C';
    return raw < 0 ? `L${Math.round(-raw * 100)}` : `R${Math.round(raw * 100)}`;
  }
  if (target.unit === 's') {
    return `${raw.toFixed(2)} s`;
  }
  if (target.unit === 'st') {
    return `${Math.round(raw)}`;
  }
  return raw.toFixed(2);
}

/**
 * Parses a typed user string into a normalized 0..1 automation value respecting target units.
 */
export function parseAutomationInput(text: string, target: AutomationTarget): number | null {
  const cleaned = text.trim().toLowerCase();
  if (!cleaned) return null;
  const num = Number.parseFloat(cleaned.replace(/[^0-9.\-+]/g, ''));
  if (!Number.isFinite(num)) return null;

  if (target.unit === 'dB') {
    const lin = Math.pow(10, Math.max(-60, Math.min(6, num)) / 20);
    return normalizeAutomationValue(lin, target);
  }
  if (target.unit === 'Hz') {
    const hz = cleaned.includes('k') ? num * 1000 : num;
    const clamped = Math.max(target.min, Math.min(target.max, hz));
    return Math.log(clamped / Math.max(1, target.min)) / Math.log(target.max / Math.max(1, target.min));
  }
  if (target.unit === '%') {
    const frac = num > 1.01 ? num / 100 : num;
    return normalizeAutomationValue(frac, target);
  }
  if (target.unit === 'pan') {
    if (cleaned.startsWith('l')) return normalizeAutomationValue(-Math.abs(num) / (num > 1 ? 100 : 1), target);
    if (cleaned.startsWith('r')) return normalizeAutomationValue(Math.abs(num) / (num > 1 ? 100 : 1), target);
    return normalizeAutomationValue(num, target);
  }
  return normalizeAutomationValue(num, target);
}
