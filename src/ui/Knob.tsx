/**
 * @file src/ui/Knob.tsx
 * @role Reusable rotary hardware knob with vertical drag, wheel fine-tune, right-click automation context menu, arm-for-recording dot, type-in value editor, and hold-to-type digits.
 * @publicAPI Knob, KnobProps
 */

import React, { useCallback, useRef, useState } from 'react';
import { AutomationTarget, getAutomationTargetKey } from '../model/automation';
import { useDawStore } from '../state/store';
import { ContextMenu, ContextMenuItem } from './ContextMenu';

export interface KnobProps {
  value: number;
  min: number;
  max: number;
  defaultValue?: number;
  step?: number;
  size?: number;
  label?: string;
  color?: string;
  bipolar?: boolean;
  unit?: 'dB' | 'Hz' | '%' | 'ms' | 's' | 'st' | 'pan' | '';
  formatValue?: (val: number) => string;
  automationTarget?: AutomationTarget;
  onChange: (value: number) => void;
}

function parseTypedKnobValue(
  rawText: string,
  min: number,
  max: number,
  unit?: KnobProps['unit']
): number | null {
  const cleaned = rawText.trim().toLowerCase();
  if (!cleaned) return null;
  const num = Number.parseFloat(cleaned.replace(/[^0-9.\-+]/g, ''));
  if (!Number.isFinite(num)) return null;

  let val = num;
  if (unit === 'dB') {
    val = Math.pow(10, num / 20);
  } else if (unit === 'Hz' && cleaned.includes('k')) {
    val = num * 1000;
  } else if (unit === '%' && num > 1.05 && max <= 1.5) {
    val = num / 100;
  } else if (unit === 's' && cleaned.includes('ms')) {
    val = num / 1000;
  } else if (unit === 'pan') {
    if (cleaned.startsWith('l')) val = -Math.abs(num) / (Math.abs(num) > 1 ? 100 : 1);
    else if (cleaned.startsWith('r')) val = Math.abs(num) / (Math.abs(num) > 1 ? 100 : 1);
  }
  return Math.max(min, Math.min(max, val));
}

export const Knob: React.FC<KnobProps> = ({
  value,
  min,
  max,
  defaultValue,
  step = 0.01,
  size = 28,
  label,
  color = '#e0913a',
  bipolar = false,
  unit = '',
  formatValue,
  automationTarget,
  onChange,
}) => {
  const createAutomationClip = useDawStore((s) => s.createAutomationClip);
  const toggleArmTarget = useDawStore((s) => s.toggleArmTarget);
  const recordAutomationSample = useDawStore((s) => s.recordAutomationSample);
  const isRecording = useDawStore((s) => s.isRecording);
  const armedKey = automationTarget ? getAutomationTargetKey(automationTarget) : null;
  const isArmed = useDawStore((s) =>
    armedKey
      ? (s.project.armedTargets ?? []).some((t) => getAutomationTargetKey(t) === armedKey)
      : false
  );

  const [dragging, setDragging] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [editing, setEditing] = useState<{ draft: string; x: number; y: number } | null>(null);

  const startY = useRef(0);
  const startVal = useRef(value);
  const digitBuffer = useRef('');

  const clamped = Math.max(min, Math.min(max, value));
  const norm = max === min ? 0 : (clamped - min) / (max - min);
  const angle = -135 + norm * 270;

  const radius = size / 2 - 3;
  const cx = size / 2;
  const cy = size / 2;

  const polarToCartesian = (deg: number) => {
    const rad = ((deg - 90) * Math.PI) / 180;
    return { x: cx + radius * Math.cos(rad), y: cy + radius * Math.sin(rad) };
  };

  const describeArc = (startAngle: number, endAngle: number) => {
    const start = polarToCartesian(endAngle);
    const end = polarToCartesian(startAngle);
    const largeArc = Math.abs(endAngle - startAngle) > 180 ? 1 : 0;
    const sweep = endAngle >= startAngle ? 0 : 1;
    return `M ${start.x} ${start.y} A ${radius} ${radius} 0 ${largeArc} ${sweep} ${end.x} ${end.y}`;
  };

  const quantize = useCallback(
    (v: number) => {
      const c = Math.max(min, Math.min(max, v));
      return Math.round(c / step) * step;
    },
    [min, max, step]
  );

  const emitChange = useCallback(
    (nextVal: number) => {
      const q = quantize(nextVal);
      onChange(q);
      if (automationTarget && isArmed && isRecording) {
        recordAutomationSample(automationTarget, q);
      }
    },
    [quantize, onChange, automationTarget, isArmed, isRecording, recordAutomationSample]
  );

  const formatted = formatValue ? formatValue(clamped) : clamped.toFixed(step >= 1 ? 0 : 2);

  const openTypeIn = (clientX: number, clientY: number) => {
    let initialDraft = clamped.toFixed(step >= 1 ? 0 : 2);
    if (unit === 'dB') {
      initialDraft = clamped <= 0.001 ? '-60' : (20 * Math.log10(clamped)).toFixed(1);
    } else if (unit === '%' && max <= 1.5) {
      initialDraft = String(Math.round(clamped * 100));
    }
    setEditing({ draft: initialDraft, x: clientX, y: clientY });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button === 2) return; // handled by onContextMenu
    e.preventDefault();
    e.stopPropagation();
    const el = e.currentTarget;
    el.focus();
    el.setPointerCapture(e.pointerId);
    setDragging(true);
    startY.current = e.clientY;
    startVal.current = clamped;
    digitBuffer.current = '';

    const onMove = (ev: PointerEvent) => {
      const dy = startY.current - ev.clientY;
      const sensitivity = ev.shiftKey ? 360 : 120;
      const delta = (dy / sensitivity) * (max - min);
      emitChange(startVal.current + delta);
    };

    const onKeyWhileHeld = (ev: KeyboardEvent) => {
      if (/^[0-9.\-+]$/.test(ev.key)) {
        ev.preventDefault();
        digitBuffer.current += ev.key;
      } else if (ev.key === 'Enter' && digitBuffer.current) {
        const parsed = parseTypedKnobValue(digitBuffer.current, min, max, unit);
        if (parsed !== null) emitChange(parsed);
        digitBuffer.current = '';
      } else if (ev.key === 'Backspace') {
        digitBuffer.current = digitBuffer.current.slice(0, -1);
      }
    };

    const onUp = () => {
      if (digitBuffer.current) {
        const parsed = parseTypedKnobValue(digitBuffer.current, min, max, unit);
        if (parsed !== null) emitChange(parsed);
        digitBuffer.current = '';
      }
      setDragging(false);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onUp);
      el.removeEventListener('pointercancel', onUp);
      window.removeEventListener('keydown', onKeyWhileHeld);
    };

    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onUp);
    el.addEventListener('pointercancel', onUp);
    window.addEventListener('keydown', onKeyWhileHeld);
  };

  const handleDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (defaultValue !== undefined) {
      emitChange(defaultValue);
    } else if (bipolar) {
      emitChange((min + max) / 2);
    }
  };

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setMenu({ x: e.clientX, y: e.clientY });
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.stopPropagation();
    const delta = (-e.deltaY / 100) * (max - min) * (e.shiftKey ? 0.01 : 0.04);
    emitChange(clamped + delta);
  };

  const trackStart = bipolar ? 0 : -135;

  const menuItems: ContextMenuItem[] = [
    ...(automationTarget
      ? [
          {
            id: 'create-auto',
            label: 'Create automation clip',
            onSelect: () => createAutomationClip(automationTarget, clamped),
          },
          {
            id: 'arm-auto',
            label: isArmed ? 'Unarm automation recording' : 'Arm for automation recording',
            checked: isArmed,
            onSelect: () => toggleArmTarget(automationTarget),
          },
          { id: 'div1', divider: true },
        ]
      : []),
    {
      id: 'type-val',
      label: `Type value${unit ? ` (${unit})` : ''}…`,
      onSelect: () => {
        if (menu) openTypeIn(menu.x, menu.y);
      },
    },
    {
      id: 'reset-val',
      label: 'Reset to default',
      onSelect: () => {
        if (defaultValue !== undefined) emitChange(defaultValue);
        else if (bipolar) emitChange((min + max) / 2);
      },
    },
  ];

  return (
    <>
      <div
        className="relative flex flex-col items-center gap-0.5 select-none shrink-0"
        title={
          label
            ? `${label}: ${formatted} (Right-click for automation / type-in, double-click reset)`
            : `${formatted} (Right-click for menu)`
        }
      >
        <div className="relative">
          <div
            role="slider"
            tabIndex={0}
            aria-label={label ?? 'Knob'}
            aria-valuemin={min}
            aria-valuemax={max}
            aria-valuenow={clamped}
            onPointerDown={handlePointerDown}
            onDoubleClick={handleDoubleClick}
            onContextMenu={handleContextMenu}
            onWheel={handleWheel}
            onKeyDown={(e) => {
              if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
                e.preventDefault();
                emitChange(clamped + step);
              } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
                e.preventDefault();
                emitChange(clamped - step);
              } else if (e.key === 'Enter') {
                const rect = e.currentTarget.getBoundingClientRect();
                openTypeIn(rect.left, rect.bottom + 4);
              }
            }}
            className={`relative cursor-ns-resize rounded-full focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#e0913a] ${
              dragging ? 'scale-105' : ''
            } ${isArmed ? 'ring-1 ring-[#ff4f5e]' : ''} transition-transform`}
            style={{ width: size, height: size }}
          >
            <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
              <path
                d={describeArc(-135, 135)}
                fill="none"
                stroke="#141418"
                strokeWidth={2.5}
                strokeLinecap="round"
              />
              {Math.abs(angle - trackStart) > 1 && (
                <path
                  d={describeArc(Math.min(trackStart, angle), Math.max(trackStart, angle))}
                  fill="none"
                  stroke={color}
                  strokeWidth={2.5}
                  strokeLinecap="round"
                />
              )}
              <circle
                cx={cx}
                cy={cy}
                r={Math.max(4, radius - 3)}
                fill="#2d2d37"
                stroke="#141418"
                strokeWidth={1}
              />
              <g transform={`rotate(${angle} ${cx} ${cy})`}>
                <line
                  x1={cx}
                  y1={cy}
                  x2={cx}
                  y2={cy - Math.max(4, radius - 4)}
                  stroke={dragging ? '#ffffff' : '#e6e6ec'}
                  strokeWidth={1.6}
                  strokeLinecap="round"
                />
              </g>
            </svg>
          </div>

          {automationTarget && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleArmTarget(automationTarget);
              }}
              title={isArmed ? 'Armed for automation recording (click to disarm)' : 'Arm for automation recording'}
              className={`absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border border-[#141418] transition-colors ${
                isArmed
                  ? isRecording
                    ? 'bg-[#ff3b4a] animate-pulse'
                    : 'bg-[#ff4f5e]'
                  : 'bg-[#343440] opacity-40 hover:opacity-100'
              }`}
            />
          )}
        </div>

        {label && (
          <span className="text-[9px] leading-none text-[#8b8d9c] whitespace-nowrap truncate max-w-[46px]">
            {dragging ? formatted : label}
          </span>
        )}
      </div>

      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          title={label ? `${label} (${formatted})` : formatted}
          items={menuItems}
          onClose={() => setMenu(null)}
        />
      )}

      {editing && (
        <div
          style={{ left: Math.max(8, editing.x - 42), top: Math.max(8, editing.y - 10) }}
          className="fixed z-[9999] flex items-center gap-1 rounded border border-[#e0913a] bg-[#1a1a20] p-1 shadow-2xl"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <input
            autoFocus
            type="text"
            value={editing.draft}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setEditing({ ...editing, draft: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                const parsed = parseTypedKnobValue(editing.draft, min, max, unit);
                if (parsed !== null) emitChange(parsed);
                setEditing(null);
              } else if (e.key === 'Escape') {
                setEditing(null);
              }
            }}
            onBlur={() => setEditing(null)}
            className="w-16 rounded bg-[#111115] px-1.5 py-0.5 font-mono text-[11px] text-white outline-none"
          />
          {unit && <span className="pr-1 font-mono text-[9px] text-[#9a9aa6]">{unit}</span>}
        </div>
      )}
    </>
  );
};
