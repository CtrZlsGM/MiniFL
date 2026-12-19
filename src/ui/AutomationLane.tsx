/**
 * @file src/ui/AutomationLane.tsx
 * @role Interactive SVG breakpoint envelope editor embedded inside Playlist automation clip blocks (click add, drag move, right-click delete/curve, double-click exact value).
 * @publicAPI AutomationLane
 */

import React, { useRef, useState } from 'react';
import { AutomationClipData, AutomationCurve, AutomationPoint } from '../model/automation';
import { useDawStore } from '../state/store';
import {
  buildAutomationFillPath,
  buildAutomationSvgPath,
  formatAutomationValue,
  parseAutomationInput,
} from './AutomationClip';
import { ContextMenu, ContextMenuItem } from './ContextMenu';

interface AutomationLaneProps {
  clip: AutomationClipData;
  durationBeats: number;
  width: number;
  height: number;
  snapBeats: number;
}

export const AutomationLane: React.FC<AutomationLaneProps> = ({
  clip,
  durationBeats,
  width,
  height,
  snapBeats,
}) => {
  const addPoint = useDawStore((s) => s.addAutomationPoint);
  const updatePoint = useDawStore((s) => s.updateAutomationPoint);
  const deletePoint = useDawStore((s) => s.deleteAutomationPoint);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; point: AutomationPoint } | null>(null);
  const [editing, setEditing] = useState<{ point: AutomationPoint; draft: string; left: number; top: number } | null>(null);

  const safeDur = Math.max(0.25, durationBeats);
  const padY = 4;
  const usableH = Math.max(2, height - padY * 2);

  const toX = (beat: number) => Math.max(0, Math.min(width, (beat / safeDur) * width));
  const toY = (val: number) => padY + (1 - Math.max(0, Math.min(1, val))) * usableH;

  const clientToCoords = (clientX: number, clientY: number, snap: boolean) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return { beat: 0, value: 0.5 };
    const x = Math.max(0, Math.min(rect.width, clientX - rect.left));
    const y = Math.max(padY, Math.min(rect.height - padY, clientY - rect.top));
    let beat = (x / Math.max(1, rect.width)) * safeDur;
    if (snap && snapBeats > 0) {
      beat = Math.round(beat / snapBeats) * snapBeats;
    }
    beat = Math.max(0, Math.min(safeDur, beat));
    const value = 1 - (y - padY) / Math.max(2, rect.height - padY * 2);
    return { beat, value: Math.max(0, Math.min(1, value)) };
  };

  const handleSvgMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const coords = clientToCoords(e.clientX, e.clientY, !e.shiftKey);
    const id = addPoint(clip.id, coords.beat, coords.value, 'linear');
    setDraggingId(id);

    const onMove = (ev: MouseEvent) => {
      const next = clientToCoords(ev.clientX, ev.clientY, !ev.shiftKey);
      updatePoint(clip.id, id, { beat: next.beat, value: next.value });
    };
    const onUp = () => {
      setDraggingId(null);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handlePointMouseDown = (e: React.MouseEvent, pt: AutomationPoint) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    setDraggingId(pt.id);

    const onMove = (ev: MouseEvent) => {
      const next = clientToCoords(ev.clientX, ev.clientY, !ev.shiftKey);
      updatePoint(clip.id, pt.id, { beat: next.beat, value: next.value });
    };
    const onUp = () => {
      setDraggingId(null);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const handlePointContextMenu = (e: React.MouseEvent, pt: AutomationPoint) => {
    e.preventDefault();
    e.stopPropagation();
    setMenu({ x: e.clientX, y: e.clientY, point: pt });
  };

  const handlePointDoubleClick = (e: React.MouseEvent, pt: AutomationPoint) => {
    e.stopPropagation();
    setEditing({
      point: pt,
      draft: formatAutomationValue(pt.value, clip.target).replace(/[^0-9.\-+lLrR]/g, ''),
      left: e.clientX,
      top: e.clientY,
    });
  };

  const strokePath = buildAutomationSvgPath(clip.points, safeDur, width, height);
  const fillPath = buildAutomationFillPath(clip.points, safeDur, width, height);

  const menuItems: ContextMenuItem[] = menu
    ? [
        {
          id: 'curve-linear',
          label: 'Curve: Linear',
          checked: menu.point.curve === 'linear',
          onSelect: () => updatePoint(clip.id, menu.point.id, { curve: 'linear' as AutomationCurve }),
        },
        {
          id: 'curve-smooth',
          label: 'Curve: Smooth (S-Curve)',
          checked: menu.point.curve === 'smooth',
          onSelect: () => updatePoint(clip.id, menu.point.id, { curve: 'smooth' as AutomationCurve }),
        },
        {
          id: 'curve-hold',
          label: 'Curve: Hold (Step)',
          checked: menu.point.curve === 'hold',
          onSelect: () => updatePoint(clip.id, menu.point.id, { curve: 'hold' as AutomationCurve }),
        },
        { id: 'div', divider: true },
        {
          id: 'edit-val',
          label: 'Type Exact Value…',
          onSelect: () =>
            setEditing({
              point: menu.point,
              draft: formatAutomationValue(menu.point.value, clip.target).replace(/[^0-9.\-+]/g, ''),
              left: menu.x,
              top: menu.y,
            }),
        },
        {
          id: 'delete-pt',
          label: 'Delete Point',
          danger: true,
          disabled: clip.points.length <= 2,
          onSelect: () => deletePoint(clip.id, menu.point.id),
        },
      ]
    : [];

  return (
    <>
      <svg
        ref={svgRef}
        width={width}
        height={height}
        className="block cursor-crosshair overflow-visible"
        onMouseDown={handleSvgMouseDown}
      >
        <path d={fillPath} fill={clip.color} fillOpacity={0.22} pointerEvents="none" />
        <path
          d={strokePath}
          fill="none"
          stroke={clip.color}
          strokeWidth={1.75}
          strokeLinejoin="round"
          pointerEvents="none"
        />
        {clip.points.map((pt) => {
          const cx = toX(pt.beat);
          const cy = toY(pt.value);
          const active = draggingId === pt.id || hoveredId === pt.id;
          return (
            <g key={pt.id}>
              <circle
                cx={cx}
                cy={cy}
                r={active ? 5 : 3.5}
                fill={active ? '#ffffff' : clip.color}
                stroke="#18181c"
                strokeWidth={1.5}
                className="cursor-grab active:cursor-grabbing"
                onMouseEnter={() => setHoveredId(pt.id)}
                onMouseLeave={() => setHoveredId(null)}
                onMouseDown={(e) => handlePointMouseDown(e, pt)}
                onContextMenu={(e) => handlePointContextMenu(e, pt)}
                onDoubleClick={(e) => handlePointDoubleClick(e, pt)}
              />
              {active && (
                <text
                  x={Math.min(width - 42, Math.max(4, cx + 6))}
                  y={Math.max(10, cy - 6)}
                  fontSize={9}
                  fill="#ffffff"
                  className="pointer-events-none font-mono drop-shadow"
                >
                  {formatAutomationValue(pt.value, clip.target)}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          title={`${clip.target.label} Point`}
          items={menuItems}
          onClose={() => setMenu(null)}
        />
      )}

      {editing && (
        <div
          style={{ left: Math.max(8, editing.left - 44), top: Math.max(8, editing.top - 16) }}
          className="fixed z-[9999] flex items-center gap-1 rounded border border-[#e0913a] bg-[#1a1a20] p-1 shadow-xl"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <input
            autoFocus
            type="text"
            value={editing.draft}
            onChange={(e) => setEditing({ ...editing, draft: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                const parsed = parseAutomationInput(editing.draft, clip.target);
                if (parsed !== null) updatePoint(clip.id, editing.point.id, { value: parsed });
                setEditing(null);
              } else if (e.key === 'Escape') {
                setEditing(null);
              }
            }}
            onBlur={() => setEditing(null)}
            className="w-20 rounded bg-[#111115] px-1.5 py-0.5 font-mono text-[11px] text-white outline-none"
          />
          {clip.target.unit && (
            <span className="pr-1 font-mono text-[9px] text-[#9a9aa6]">{clip.target.unit}</span>
          )}
        </div>
      )}
    </>
  );
};
