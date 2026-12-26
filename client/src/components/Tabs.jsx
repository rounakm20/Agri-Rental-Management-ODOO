import { tr } from '../lib/lang.js';

export function Tabs({ items = [], value, onChange }) {
  return (
    <div
      className="flex gap-1 overflow-x-auto border-b border-line"
      role="tablist"
    >
      {items.map((item) => {
        const active = item.value === value;
        return (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange && onChange(item.value)}
            className={`min-h-11 shrink-0 cursor-pointer border-b-2 px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors duration-150 ${
              active
                ? 'border-brand text-brand'
                : 'border-transparent text-muted hover:text-ink'
            }`}
          >
            {tr(item.label)}
          </button>
        );
      })}
    </div>
  );
}
