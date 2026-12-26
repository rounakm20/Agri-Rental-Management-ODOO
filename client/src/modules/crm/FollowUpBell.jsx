import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Bell } from 'lucide-react';
import { REAL_STAFF_BOOKINGS } from '../../lib/api.js';
import { phone } from '../../lib/format.js';
import { tr, useAppLang } from '../../lib/lang.js';
import { useApi } from '../../lib/useApi.js';

const CHANGED = 'dharti-follow-ups';
// Call after saving a ticket, so the number on the bell is right at once
export const followUpsChanged = () => window.dispatchEvent(new Event(CHANGED));

export default function FollowUpBell() {
  useAppLang();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);
  const { data, reload } = useApi('/follow-ups', { every: 60000, real: REAL_STAFF_BOOKINGS });
  const reloadRef = useRef(reload);
  reloadRef.current = reload;

  useEffect(() => {
    const onChanged = () => reloadRef.current();
    window.addEventListener(CHANGED, onChanged);
    return () => window.removeEventListener(CHANGED, onChanged);
  }, []);

  const items = data || [];

  useEffect(() => {
    if (!open) return undefined;
    const onClick = (e) => {
      if (boxRef.current && !boxRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="relative" ref={boxRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={tr('Due follow-ups ({n})', { n: items.length })}
        className="relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-line bg-card text-ink transition-colors duration-150 hover:bg-page"
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {items.length > 0 ? (
          <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-bad px-1 text-[11px] font-semibold tabular-nums text-white">
            {items.length > 9 ? '9+' : items.length}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="absolute right-0 top-12 z-40 w-80 max-w-[90vw] rounded-lg border border-line bg-card">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <p className="text-sm font-semibold text-ink">{tr('Due follow-ups')}</p>
            <span className="text-xs tabular-nums text-muted">{tr('{n} due', { n: items.length })}</span>
          </div>

          {items.length === 0 ? (
            <div className="px-4 py-6 text-center text-sm text-muted">
             {tr('No follow-ups due right now.')}
            </div>
          ) : (
            <div className="max-h-80 divide-y divide-line overflow-y-auto">
              {items.map((ticket) => (
                <button
                  key={ticket.id}
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    navigate(`/app/tickets?ticket=${ticket.id}`);
                  }}
                  className="block w-full cursor-pointer px-4 py-3 text-left transition-colors duration-150 hover:bg-page"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-medium text-ink">{ticket.name}</span>
                    <span className="shrink-0 text-xs tabular-nums text-muted">
                      {phone(ticket.phone)}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-muted">
                    {ticket.last_note || tr('No note added')}
                  </p>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
