/**
 * @file src/ui/Panel.tsx
 * @role Dockable, resizable FL-style studio panel frame with header bar and focus state.
 * @publicAPI Panel
 */

import React from 'react';
import { X } from 'lucide-react';

interface PanelProps {
  title: string;
  shortcut?: string;
  active?: boolean;
  headerRight?: React.ReactNode;
  className?: string;
  onFocus?: () => void;
  onClose?: () => void;
  children: React.ReactNode;
}

export const Panel: React.FC<PanelProps> = ({
  title,
  shortcut,
  active = false,
  headerRight,
  className = '',
  onFocus,
  onClose,
  children,
}) => {
  return (
    <section
      onMouseDown={onFocus}
      className={`flex flex-col min-h-0 min-w-0 bg-[#202026] border rounded-[4px] overflow-hidden ${
        active ? 'border-[#4a4a58]' : 'border-[#2a2a32]'
      } ${className}`}
    >
      <header className="flex items-center justify-between gap-2 px-2.5 h-8 bg-[#25252d] border-b border-[#2a2a32] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`text-[11px] font-semibold tracking-wide whitespace-nowrap truncate ${
              active ? 'text-[#e0913a]' : 'text-[#d4d6e0]'
            }`}
          >
            {title}
          </span>
          {shortcut && (
            <span className="text-[10px] font-mono text-[#6c6f7e] whitespace-nowrap shrink-0">
              {shortcut}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 min-w-0 shrink-0">
          {headerRight}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              title={`Hide ${title}`}
              className="p-0.5 rounded text-[#8b8d9c] hover:text-[#e6e6ec] hover:bg-[#32323e] transition-colors shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </header>
      <div className="flex-1 min-h-0 min-w-0 flex flex-col overflow-hidden">{children}</div>
    </section>
  );
};
