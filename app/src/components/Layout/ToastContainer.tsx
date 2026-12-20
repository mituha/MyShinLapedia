import React from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useNotification } from '../../contexts/NotificationContext';

export const ToastContainer: React.FC = () => {
  const { toasts, dismissToast } = useNotification();
  if (toasts.length === 0) return null;

  return (
    <div className="toast-container" role="region" aria-label="通知">
      {toasts.map((toast) => {
        const icon =
          toast.level === 'success' ? (
            <CheckCircle2 size={15} />
          ) : toast.level === 'warning' ? (
            <AlertTriangle size={15} />
          ) : toast.level === 'error' ? (
            <AlertCircle size={15} />
          ) : (
            <Info size={15} />
          );
        return (
          <div key={toast.id} className={`toast-item ${toast.level}`} role="status">
            <span className="toast-icon">{icon}</span>
            <span className="toast-message">{toast.message}</span>
            <button
              type="button"
              className="toast-close"
              onClick={() => dismissToast(toast.id)}
              aria-label="通知を閉じる"
            >
              <X size={13} />
            </button>
          </div>
        );
      })}
    </div>
  );
};
