/**
 * @file src/ui/ContextMenu.tsx
 * @role Reusable FL-style right-click context menu rendered in a portal with viewport clamping and Escape/click-outside dismissal.
 * @publicAPI ContextMenuItem, ContextMenuProps, ContextMenu
 */

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface ContextMenuItem {
  id: string;
  label?: string;
  shortcut?: string;
  icon?: React.ReactNode;
  checked?: boolean;
  danger?: boolean;
  disabled?: boolean;
  divider?: boolean;
  onSelect?: () => void;
}

export interface ContextMenuProps {
  x: number;
  y: number;
  items: ContextMenuItem[];
  onClose: () => void;
  title?: string;
}

export const ContextMenu: React.FC<ContextMenuProps> = ({ x, y, items, onClose, title }) => {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: x, top: y });

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 8;
    const left = Math.max(pad, Math.min(window.innerWidth - rect.width - pad, x));
    const top = Math.max(pad, Math.min(window.innerHeight - rect.height - pad, y));
    setPos({ left, top });
  }, [x, y, items.length]);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    const onScroll = () => onClose();

    window.addEventListener('mousedown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('mousedown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', onScroll);
    };
  }, [onClose]);

  return createPortal(
    <div
      ref={menuRef}
      style={{ left: pos.left, top: pos.top }}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-[9999] min-w-[180px] rounded border border-[#3a3a44] bg-[#202026]/95 py-1 text-[11px] text-[#e4e4ea] shadow-2xl backdrop-blur-sm select-none"
    >
      {title && (
        <div className="border-b border-[#31313a] px-2.5 py-1 text-[10px] font-semibold tracking-wide text-[#9a9aa6] uppercase">
          {title}
        </div>
      )}
      {items.map((item) => {
        if (item.divider) {
          return <div key={item.id} className="my-1 border-t border-[#31313a]" />;
        }
        return (
          <button
            key={item.id}
            type="button"
            disabled={item.disabled}
            onClick={(e) => {
              e.stopPropagation();
              if (item.disabled) return;
              item.onSelect?.();
              onClose();
            }}
            className={`flex w-full items-center justify-between gap-3 px-2.5 py-1.5 text-left transition-colors ${
              item.disabled
                ? 'cursor-not-allowed text-[#5a5a66]'
                : item.danger
                  ? 'hover:bg-[#d9534f]/20 text-[#ff8682]'
                  : 'hover:bg-[#e0913a]/20 hover:text-white'
            }`}
          >
            <span className="flex items-center gap-2 truncate">
              <span className="w-3 text-center text-[#9ece6a]">
                {item.checked ? '✓' : item.icon ?? ''}
              </span>
              <span className="truncate">{item.label}</span>
            </span>
            {item.shortcut && (
              <span className="shrink-0 font-mono text-[9px] text-[#7c7c88]">{item.shortcut}</span>
            )}
          </button>
        );
      })}
    </div>,
    document.body
  );
};
