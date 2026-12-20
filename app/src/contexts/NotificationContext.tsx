import React, { createContext, useCallback, useContext, useRef, useState } from 'react';

export type ToastLevel = 'info' | 'success' | 'warning' | 'error';

export interface ToastItem {
  id: string;
  level: ToastLevel;
  message: string;
}

interface NotificationContextType {
  toasts: ToastItem[];
  statusMessage: string | null;
  notify: (message: string, level?: ToastLevel) => void;
  flashStatus: (message: string, durationMs?: number) => void;
  dismissToast: (id: string) => void;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const statusTimerRef = useRef<number | null>(null);
  const seqRef = useRef(0);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const flashStatus = useCallback((message: string, durationMs = 3000) => {
    setStatusMessage(message);
    if (statusTimerRef.current !== null) {
      window.clearTimeout(statusTimerRef.current);
    }
    statusTimerRef.current = window.setTimeout(() => {
      setStatusMessage(null);
      statusTimerRef.current = null;
    }, durationMs);
  }, []);

  const notify = useCallback(
    (message: string, level: ToastLevel = 'info') => {
      const id = `toast-${Date.now()}-${++seqRef.current}`;
      setToasts((prev) => [...prev.slice(-3), { id, level, message }]);
      flashStatus(message);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, level === 'error' ? 5000 : 3200);
    },
    [flashStatus],
  );

  return (
    <NotificationContext.Provider
      value={{ toasts, statusMessage, notify, flashStatus, dismissToast }}
    >
      {children}
    </NotificationContext.Provider>
  );
};

export function useNotification(): NotificationContextType {
  const ctx = useContext(NotificationContext);
  if (!ctx) {
    throw new Error('useNotification must be used within a NotificationProvider');
  }
  return ctx;
}
