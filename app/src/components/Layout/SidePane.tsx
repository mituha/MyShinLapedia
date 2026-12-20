import React, { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

const SIDE_PANE_WIDTH_KEY = 'my-shinlapedia:side-pane-width';
const MIN_WIDTH = 200;
const MAX_WIDTH = 520;
const DEFAULT_WIDTH = 292;

interface SidePaneProps {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}

export const SidePane: React.FC<SidePaneProps> = ({ title, onClose, children }) => {
  const [width, setWidth] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(SIDE_PANE_WIDTH_KEY));
      if (Number.isFinite(saved) && saved >= MIN_WIDTH && saved <= MAX_WIDTH) {
        return saved;
      }
    } catch {
      // 無視
    }
    return DEFAULT_WIDTH;
  });

  const [isDragging, setIsDragging] = useState(false);
  const startXRef = useRef(0);
  const startWidthRef = useRef(DEFAULT_WIDTH);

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
      const delta = e.clientX - startXRef.current;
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
  }, [isDragging]);

  useEffect(() => {
    try {
      localStorage.setItem(SIDE_PANE_WIDTH_KEY, String(width));
    } catch {
      // 無視
    }
  }, [width]);

  return (
    <aside className="side-pane" style={{ width: `${width}px` }} aria-label={title}>
      <div className="side-pane-header">
        <span className="side-pane-title">{title}</span>
        <button
          type="button"
          className="side-pane-close-btn"
          onClick={onClose}
          title="サイドペインを閉じる"
          aria-label="サイドペインを閉じる"
        >
          <X size={15} />
        </button>
      </div>

      <div className="side-pane-content">{children}</div>

      <div
        className={`side-pane-resizer ${isDragging ? 'dragging' : ''}`}
        onMouseDown={handleStartResize}
        title="ドラッグしてサイドペインの幅を調整"
      />
    </aside>
  );
};
