import { createContext, useCallback, useContext, useState } from 'react';
import { X } from 'lucide-react';
import { tr } from '../lib/lang.js';

const ToastContext = createContext(null);

let nextId = 1;

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);

  const dismiss = useCallback((id) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    (message, kind = 'good') => {
      const id = nextId++;
      setItems((prev) => [...prev, { id, message, kind }]);
      window.setTimeout(() => {
        dismiss(id);
      }, 3500);
    },
    [dismiss]
  );

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div
        className="no-print fixed right-4 bottom-4 left-4 z-50 flex flex-col items-end gap-2 pointer-events-none sm:left-auto sm:w-96"
        aria-live="polite"
      >
        {items.map((item) => {
          const dotColor =
            item.kind === 'bad'
              ? 'bg-bad'
              : item.kind === 'warn'
              ? 'bg-warn'
              : 'bg-good';
          const borderColor =
            item.kind === 'bad'
              ? 'border-bad'
              : item.kind === 'warn'
              ? 'border-warn'
              : 'border-line';
          return (
            <div
              key={item.id}
              className={`pointer-events-auto flex w-full items-center justify-between gap-3 rounded-lg border bg-card px-4 py-3 text-sm text-ink ${borderColor}`}
            >
              <div className="flex items-center gap-2.5">
                <span className={`h-2 w-2 shrink-0 rounded-full ${dotColor}`} aria-hidden="true" />
                <span>{tr(item.message)}</span>
              </div>
              <button
                type="button"
                onClick={() => dismiss(item.id)}
                aria-label={tr('Close notification')}
                className="cursor-pointer rounded p-1 text-muted transition-colors duration-150 hover:text-ink"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used inside ToastProvider');
  }
  return ctx;
}
