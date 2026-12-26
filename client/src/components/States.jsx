import { AlertCircle, Inbox, Loader2 } from 'lucide-react';
import { tr } from '../lib/lang.js';
import { Button } from './Button.jsx';

export function Loading({ text = 'Loading...' }) {
  return (
    <div className="flex items-center justify-center gap-2 rounded-lg border border-line bg-card px-4 py-10 text-sm text-muted">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      <span>{tr(text)}</span>
    </div>
  );
}

export function ErrorBox({ error, onRetry, retryLabel = 'Try again' }) {
  const message =
    typeof error === 'string'
      ? error
      : error?.message || 'Something went wrong. Please try again.';

  return (
    <div
      className="flex flex-col items-start gap-3 rounded-lg border border-bad bg-card p-4 sm:flex-row sm:items-center sm:justify-between"
      role="alert"
    >
      <div className="flex items-start gap-2.5 text-bad">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <p className="text-sm">{tr(message)}</p>
      </div>
      {onRetry ? (
        <Button kind="plain" onClick={onRetry}>
          {tr(retryLabel)}
        </Button>
      ) : null}
    </div>
  );
}

export function Empty({ title = 'Nothing here yet', text, action }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-line bg-card px-6 py-10 text-center">
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg border border-line text-muted">
        <Inbox className="h-5 w-5" aria-hidden="true" />
      </div>
      <h3 className="text-base font-semibold text-ink">{tr(title)}</h3>
      {text ? <p className="mt-1 max-w-md text-sm text-muted">{tr(text)}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
