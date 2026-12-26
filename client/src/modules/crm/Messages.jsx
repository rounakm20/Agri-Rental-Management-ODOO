import { useMemo, useState } from 'react';
import { Empty, ErrorBox, Loading, Page, Status } from '../../components/index.js';
import { dateTime, phone } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';

export function Messages() {
  const { data, loading, error, reload } = useApi('/messages', { every: 5000 });
  const [selectedPhone, setSelectedPhone] = useState(null);

  const threads = useMemo(() => {
    const map = new Map();
    for (const msg of data || []) {
      const existing = map.get(msg.phone);
      if (!existing) {
        map.set(msg.phone, {
          phone: msg.phone,
          name: msg.name,
          lastText: msg.text,
          lastAt: msg.created_at,
          messages: [msg],
        });
      } else {
        existing.messages.push(msg);
        if (String(msg.created_at) >= String(existing.lastAt)) {
          existing.lastText = msg.text;
          existing.lastAt = msg.created_at;
        }
      }
    }
    return [...map.values()].sort((a, b) => String(b.lastAt).localeCompare(String(a.lastAt)));
  }, [data]);

  const activePhone = selectedPhone || threads[0]?.phone || null;
  const activeThread = threads.find((t) => t.phone === activePhone) || null;

  return (
    <Page title="Messages">
      {loading ? <Loading /> : null}
      {error ? <ErrorBox error={error} onRetry={reload} /> : null}

      {!loading && !error && threads.length === 0 ? (
        <Empty title="No messages yet" text="WhatsApp reminders and farmer replies will appear here." />
      ) : null}

      {!loading && !error && threads.length > 0 ? (
        <div className="grid min-h-[480px] overflow-hidden rounded-lg border border-line bg-card md:grid-cols-[280px_1fr]">
          {/* People list */}
          <div className="border-b border-line md:border-b-0 md:border-r">
            <div className="border-b border-line bg-page px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted">
              Conversations (Read only)
            </div>
            <div className="divide-y divide-line">
              {threads.map((t) => {
                const active = t.phone === activePhone;
                return (
                  <button
                    key={t.phone}
                    type="button"
                    onClick={() => setSelectedPhone(t.phone)}
                    className={`block w-full cursor-pointer px-4 py-3 text-left transition-colors duration-150 ${
                      active ? 'bg-page' : 'bg-card hover:bg-page'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium text-ink">{t.name}</span>
                      <span className="shrink-0 text-[11px] tabular-nums text-muted">
                        {phone(t.phone)}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-1 text-xs text-muted">{t.lastText}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Messages pane */}
          <div className="flex flex-col">
            {activeThread ? (
              <>
                <div className="flex items-center justify-between border-b border-line bg-page px-4 py-3">
                  <div>
                    <p className="text-sm font-semibold text-ink">{activeThread.name}</p>
                    <p className="text-xs tabular-nums text-muted">{phone(activeThread.phone)}</p>
                  </div>
                  <span className="rounded border border-line bg-card px-2 py-0.5 text-xs text-muted">
                    Auto-refresh 5s
                  </span>
                </div>

                <div className="flex-1 space-y-3 overflow-y-auto p-4">
                  {[...activeThread.messages]
                    .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))
                    .map((msg) => {
                      const out = msg.direction === 'out';
                      return (
                        <div
                          key={msg.id}
                          className={`flex ${out ? 'justify-end' : 'justify-start'}`}
                        >
                          <div
                            className={`max-w-[85%] rounded-lg border px-4 py-2.5 text-sm sm:max-w-md ${
                              out
                                ? 'border-brand bg-brand text-butter'
                                : 'border-line bg-page text-ink'
                            }`}
                          >
                            <p>{msg.text}</p>
                            <div
                              className={`mt-1.5 flex items-center justify-end gap-2 text-[11px] ${
                                out ? 'text-butter/80' : 'text-muted'
                              }`}
                            >
                              <span>{dateTime(msg.created_at)}</span>
                              {out && msg.status ? <span className="capitalize">· {msg.status}</span> : null}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                </div>
                <div className="border-t border-line bg-page px-4 py-2.5 text-center text-xs text-muted">
                  Read-only WhatsApp log. Replies are logged automatically.
                </div>
              </>
            ) : (
              <div className="flex flex-1 items-center justify-center p-6 text-sm text-muted">
                Select a conversation
              </div>
            )}
          </div>
        </div>
      ) : null}
    </Page>
  );
}
