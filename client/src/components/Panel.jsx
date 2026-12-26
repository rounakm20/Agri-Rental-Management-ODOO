import { useEffect } from 'react';
import { X } from 'lucide-react';
import { tr } from '../lib/lang.js';

export function Panel({ open, title, onClose, children }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && onClose) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={tr(title) || 'Panel'}>
      <div
        className="fixed inset-0 bg-ink/40"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 flex h-full w-full flex-col bg-card md:max-w-lg md:border-l md:border-line">
        <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-6 sm:py-4">
          <h2 className="text-base font-semibold text-ink">{tr(title)}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr('Close')}
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-line bg-card text-ink transition-colors duration-150 hover:bg-page"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 sm:p-6">{children}</div>
      </div>
    </div>
  );
}
