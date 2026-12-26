import { tr } from '../lib/lang.js';

export function Card({ title, actions, className = '', bodyClassName = '', children }) {
  return (
    <section className={`rounded-lg border border-line bg-card ${className}`}>
      {title || actions ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3 sm:px-6 sm:py-4">
          {title ? <h2 className="text-base font-semibold text-ink">{tr(title)}</h2> : <div />}
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      <div className={`p-4 sm:p-6 ${bodyClassName}`}>{children}</div>
    </section>
  );
}
