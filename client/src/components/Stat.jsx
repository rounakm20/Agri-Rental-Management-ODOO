import { tr } from '../lib/lang.js';

export function Stat({ label, value, note }) {
  return (
    <div className="rounded-lg border border-line bg-card p-4 sm:p-6">
      <p className="text-sm text-muted">{tr(label)}</p>
      <p className="mt-2 text-2xl font-semibold tabular-nums text-ink">{value}</p>
      {note ? <p className="mt-1 text-xs text-muted">{note}</p> : null}
    </div>
  );
}
