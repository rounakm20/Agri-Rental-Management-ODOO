import { useId } from 'react';
import { tr } from '../lib/lang.js';

const fieldClass = (hasError) =>
  `block w-full min-h-12 md:min-h-10 rounded-lg border bg-card px-3 py-2 text-base md:text-sm text-ink placeholder:text-muted/70 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:bg-page disabled:text-muted ${
    hasError ? 'border-bad' : 'border-line'
  }`;

export function Input({ label, error, hint, id, className = '', ...rest }) {
  const autoId = useId();
  const inputId = id || autoId;

  return (
    <div className="space-y-1.5">
      {label ? (
        <label htmlFor={inputId} className="block text-sm font-medium text-ink">
          {tr(label)}
        </label>
      ) : null}
      <input
        id={inputId}
        aria-invalid={error ? 'true' : undefined}
        className={`${fieldClass(Boolean(error))} ${className}`}
        {...rest}
        placeholder={tr(rest.placeholder)}
      />
      {error ? (
        <p className="text-sm text-bad" role="alert">
          {tr(error)}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted">{tr(hint)}</p>
      ) : null}
    </div>
  );
}

export function Select({
  label,
  options = [],
  error,
  hint,
  placeholder,
  id,
  className = '',
  ...rest
}) {
  const autoId = useId();
  const selectId = id || autoId;

  return (
    <div className="space-y-1.5">
      {label ? (
        <label htmlFor={selectId} className="block text-sm font-medium text-ink">
          {tr(label)}
        </label>
      ) : null}
      <select
        id={selectId}
        aria-invalid={error ? 'true' : undefined}
        className={`${fieldClass(Boolean(error))} ${className}`}
        {...rest}
      >
        {placeholder !== undefined ? <option value="">{tr(placeholder)}</option> : null}
        {options.map((opt) => (
          <option key={String(opt.value)} value={opt.value}>
            {tr(opt.label)}
          </option>
        ))}
      </select>
      {error ? (
        <p className="text-sm text-bad" role="alert">
          {tr(error)}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted">{tr(hint)}</p>
      ) : null}
    </div>
  );
}

export function TextArea({ label, error, hint, id, rows = 3, className = '', ...rest }) {
  const autoId = useId();
  const areaId = id || autoId;

  return (
    <div className="space-y-1.5">
      {label ? (
        <label htmlFor={areaId} className="block text-sm font-medium text-ink">
          {tr(label)}
        </label>
      ) : null}
      <textarea
        id={areaId}
        rows={rows}
        aria-invalid={error ? 'true' : undefined}
        className={`${fieldClass(Boolean(error))} ${className}`}
        {...rest}
        placeholder={tr(rest.placeholder)}
      />
      {error ? (
        <p className="text-sm text-bad" role="alert">
          {tr(error)}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted">{tr(hint)}</p>
      ) : null}
    </div>
  );
}
