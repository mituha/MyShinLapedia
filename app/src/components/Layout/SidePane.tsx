import React, { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

const LEGACY_SIDE_PANE_WIDTH_KEY = 'my-shinlapedia:side-pane-width';
const MIN_WIDTH = 200;
const MAX_WIDTH = 520;
const DEFAULT_LEFT_WIDTH = 292;
const DEFAULT_RIGHT_WIDTH = 310;

export type SidePanePosition = 'left' | 'right';

function getStorageKey(side: SidePanePosition): string {
  return `my-shinlapedia:side-pane-width:${side}`;
}

interface SidePaneProps {
  side?: SidePanePosition;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}

export const SidePane: React.FC<SidePaneProps> = ({
  side = 'left',
  title,
  onClose,
  children,
}) => {
  const defaultWidth = side === 'left' ? DEFAULT_LEFT_WIDTH : DEFAULT_RIGHT_WIDTH;

  const [width, setWidth] = useState<number>(() => {
    try {
      const raw =
        localStorage.getItem(getStorageKey(side)) ??
        (side === 'left' ? localStorage.getItem(LEGACY_SIDE_PANE_WIDTH_KEY) : null);
      const saved = Number(raw);
      if (Number.isFinite(saved) && saved >= MIN_WIDTH && saved <= MAX_WIDTH) {
        return saved;
      }
    } catch {
      // 無視
    }
    return defaultWidth;
  });

  const [isDragging, setIsDragging] = useState(false);
  const startXRef = useRef(0);
  const startWidthRef = useRef(defaultWidth);

  const handleStartResize = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      setIsDragging(true);
      startXRef.current = e.clientX;
      startWidthRef.current = width;
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
    },
    [width],
  );

  useEffect(() => {
    if (!isDragging) return;
    const handleMouseMove = (e: MouseEvent) => {
      // 左ペインは右ドラッグで広がり、右ペインは左ドラッグで広がる
      const delta =
        side === 'left'
          ? e.clientX - startXRef.current
          : startXRef.current - e.clientX;
      const next = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, startWidthRef.current + delta));
      setWidth(next);
    };
    const handleMouseUp = () => {
      setIsDragging(false);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, side]);

  useEffect(() => {
    try {
      localStorage.setItem(getStorageKey(side), String(width));
    } catch {
      // 無視
    }
  }, [side, width]);

  const sideLabel = side === 'left' ? '左サイドペイン' : '右サイドペイン';

  return (
    <aside
      className={`side-pane side-${side}`}
      style={{ width: `${width}px` }}
      aria-label={title}
    >
      <div className="side-pane-header">
        <span className="side-pane-title">{title}</span>
        <button
          type="button"
          className="side-pane-close-btn"
          onClick={onClose}
          title={`${sideLabel}を閉じる`}
          aria-label={`${sideLabel}を閉じる`}
        >
          <X size={15} />
        </button>
      </div>

      <div className="side-pane-content">{children}</div>

      <div
        className={`side-pane-resizer side-${side} ${isDragging ? 'dragging' : ''}`}
        onMouseDown={handleStartResize}
        title={`ドラッグして${sideLabel}の幅を調整`}
      />
    </aside>
  );
};
