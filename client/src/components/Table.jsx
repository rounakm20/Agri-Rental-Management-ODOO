import { tr } from '../lib/lang.js';
import { Empty, ErrorBox, Loading } from './States.jsx';

export function Table({
  columns = [],
  rows = [],
  onRowClick,
  empty,
  loading = false,
  error = null,
  onRetry,
  keyField = 'id',
}) {
  if (loading) return <Loading />;
  if (error) return <ErrorBox error={error} onRetry={onRetry} />;

  if (!rows || rows.length === 0) {
    if (empty) return typeof empty === 'string' ? <Empty title={empty} /> : empty;
    return <Empty title="No records found" text="Try changing filters or adding a new entry." />;
  }

  const getKey = (row, idx) => row?.[keyField] ?? idx;

  return (
    <div>
      {/* Desktop table */}
      <div className="hidden overflow-x-auto rounded-lg border border-line bg-card md:block">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-line bg-page">
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={`px-4 py-3 font-medium text-muted ${
                    col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : 'text-left'
                  }`}
                >
                  {tr(col.label)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((row, idx) => (
              <tr
                key={getKey(row, idx)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={
                  onRowClick
                    ? 'cursor-pointer transition-colors duration-150 hover:bg-page'
                    : undefined
                }
              >
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={`px-4 py-3 align-middle text-ink ${
                      col.align === 'right'
                        ? 'text-right tabular-nums'
                        : col.align === 'center'
                        ? 'text-center'
                        : 'text-left'
                    }`}
                  >
                    {col.render ? col.render(row) : row?.[col.key] ?? '—'}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile stacked cards */}
      <div className="space-y-3 md:hidden">
        {rows.map((row, idx) => {
          const Tag = onRowClick ? 'button' : 'div';
          return (
            <Tag
              key={getKey(row, idx)}
              type={onRowClick ? 'button' : undefined}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={`block w-full rounded-lg border border-line bg-card p-4 text-left ${
                onRowClick ? 'cursor-pointer transition-colors duration-150 hover:bg-page' : ''
              }`}
            >
              <dl className="space-y-2">
                {columns.map((col) => (
                  <div key={col.key} className="flex items-start justify-between gap-3 text-sm">
                    <dt className="shrink-0 text-muted">{tr(col.label)}</dt>
                    <dd
                      className={`min-w-0 break-words text-right text-ink ${
                        col.align === 'right' ? 'tabular-nums' : ''
                      }`}
                    >
                      {col.render ? col.render(row) : row?.[col.key] ?? '—'}
                    </dd>
                  </div>
                ))}
              </dl>
            </Tag>
          );
        })}
      </div>
    </div>
  );
}
