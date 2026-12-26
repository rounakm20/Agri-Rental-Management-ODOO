import { tr } from '../lib/lang.js';

const STATUS_MAP = {
  requested: { dot: 'bg-warn', text: 'text-warn', label: 'Requested' },
  confirmed: { dot: 'bg-brand', text: 'text-brand', label: 'Confirmed' },
  scheduled: { dot: 'bg-brand', text: 'text-brand', label: 'Scheduled' },
  in_progress: { dot: 'bg-warn', text: 'text-warn', label: 'In progress' },
  finished: { dot: 'bg-good', text: 'text-good', label: 'Finished' },
  billed: { dot: 'bg-good', text: 'text-good', label: 'Billed' },
  disputed: { dot: 'bg-bad', text: 'text-bad', label: 'Disputed' },
  cancelled: { dot: 'bg-muted', text: 'text-muted', label: 'Cancelled' },

  open: { dot: 'bg-warn', text: 'text-warn', label: 'Open' },
  closed: { dot: 'bg-muted', text: 'text-muted', label: 'Closed' },
  fixed: { dot: 'bg-good', text: 'text-good', label: 'Fixed' },

  in: { dot: 'bg-good', text: 'text-good', label: 'Available' },
  out: { dot: 'bg-warn', text: 'text-warn', label: 'Rented out' },
  broken: { dot: 'bg-bad', text: 'text-bad', label: 'Broken' },

  due: { dot: 'bg-warn', text: 'text-warn', label: 'Due' },
  paid: { dot: 'bg-good', text: 'text-good', label: 'Paid' },

  overused: { dot: 'bg-bad', text: 'text-bad', label: 'Overused' },
  normal: { dot: 'bg-good', text: 'text-good', label: 'Normal' },
  idle: { dot: 'bg-warn', text: 'text-warn', label: 'Idle' },

  active: { dot: 'bg-good', text: 'text-good', label: 'Active' },
  inactive: { dot: 'bg-muted', text: 'text-muted', label: 'Inactive' },

  sent: { dot: 'bg-good', text: 'text-good', label: 'Sent' },
  delivered: { dot: 'bg-good', text: 'text-good', label: 'Delivered' },
  failed: { dot: 'bg-bad', text: 'text-bad', label: 'Failed' },
};

export function Status({ value, label }) {
  const key = String(value ?? '').toLowerCase();
  const meta = STATUS_MAP[key] || {
    dot: 'bg-muted',
    text: 'text-muted',
    label: value ? String(value).replace(/_/g, ' ') : '—',
  };

  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-medium">
      <span className={`h-2 w-2 shrink-0 rounded-full ${meta.dot}`} aria-hidden="true" />
      <span className={meta.text}>{tr(label || meta.label)}</span>
    </span>
  );
}
