import { useEffect, useMemo, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { Button, Empty, ErrorBox, Input, Loading, Page, useToast } from '../../components/index.js';
import { api, REAL_STAFF_BOOKINGS } from '../../lib/api.js';
import { cleanPhone, dateTime, phone } from '../../lib/format.js';
import { tr, useAppLang } from '../../lib/lang.js';
import { useApi } from '../../lib/useApi.js';

const REAL = { real: REAL_STAFF_BOOKINGS };

// In fake mode staff write as the farmer here, to try the booking chat without WhatsApp
function TestChat({ phoneNumber, options, onSent }) {
  const toast = useToast();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);

  const send = async (message, optionId = null) => {
    if (!message.trim()) return;
    setSending(true);
    try {
      await api('POST', '/messages/test', { phone: phoneNumber, text: message.trim(), option_id: optionId }, REAL);
      setText('');
      await onSent();
    } catch (err) {
      toast(err.message || 'Could not send', 'bad');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-3 border-t border-line bg-page p-3">
      {options?.length ? (
        <div className="flex flex-wrap gap-2">
          {options.map((o) => (
            <Button key={o.id} disabled={sending} onClick={() => send(o.title, o.id)}>
              {o.title}
            </Button>
          ))}
        </div>
      ) : null}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
      >
        <div className="min-w-0 flex-1">
          <Input
            aria-label={tr('Write as the farmer')}
            placeholder="Write as the farmer, for example Hi"
            maxLength={1000}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
        <Button kind="main" type="submit" loading={sending} aria-label={tr('Send')}>
          <Send className="h-4 w-4" aria-hidden="true" />
        </Button>
      </form>
    </div>
  );
}

export function Messages() {
  useAppLang();
  const { data, loading, error, reload } = useApi('/messages', { ...REAL, every: 5000 });
  const mode = useApi(REAL_STAFF_BOOKINGS ? '/message-mode' : null, REAL).data?.mode;
  const [newPhone, setNewPhone] = useState('');
  const [testPhone, setTestPhone] = useState(null); // a new number without messages yet
  const chatRef = useRef(null);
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
    const list = [...map.values()].sort((a, b) => String(b.lastAt).localeCompare(String(a.lastAt)));
    if (testPhone && !map.has(testPhone)) {
      list.unshift({ phone: testPhone, name: 'Test farmer', lastText: 'New test chat', lastAt: '', messages: [] });
    }
    return list;
  }, [data, testPhone]);

  const activePhone = selectedPhone || threads[0]?.phone || null;
  const activeThread = threads.find((t) => t.phone === activePhone) || null;
  const count = activeThread?.messages.length;

  // Keep the newest message in view
  useEffect(() => {
    if (chatRef.current) chatRef.current.scrollTop = chatRef.current.scrollHeight;
  }, [activePhone, count]);

  const startTest = (e) => {
    e.preventDefault();
    const digits = cleanPhone(newPhone);
    if (digits.length !== 10) return;
    setTestPhone(digits);
    setSelectedPhone(digits);
    setNewPhone('');
  };

  return (
    <Page title="Messages">
      {mode === 'fake' ? (
        <div className="mb-4 flex flex-col gap-3 rounded-lg border border-butter-deep bg-butter p-4 lg:flex-row lg:items-center lg:justify-between">
          <p className="text-sm text-ink">
            <strong>{tr('Test mode:')}</strong>{' '}{tr('nothing is sent on WhatsApp. Enter a number and write “Hi” as the farmer to try the booking chat.')}
          </p>
          <form onSubmit={startTest} className="flex shrink-0 gap-2">
            <Input
              aria-label={tr('Farmer number for a test chat')}
              inputMode="numeric"
              placeholder="10-digit number"
              value={newPhone}
              onChange={(e) => setNewPhone(e.target.value)}
            />
            <Button kind="main" type="submit" disabled={cleanPhone(newPhone).length !== 10}>
              {tr('Start chat')}
            </Button>
          </form>
        </div>
      ) : null}

      {loading && !data ? <Loading /> : null}
      {error && !data ? <ErrorBox error={error} onRetry={reload} /> : null}

      {data && threads.length === 0 ? (
        <Empty title="No messages yet" text="WhatsApp reminders and farmer replies will appear here." />
      ) : null}

      {data && threads.length > 0 ? (
        <div className="grid min-h-[480px] overflow-hidden rounded-lg border border-line bg-card md:grid-cols-[280px_1fr]">
          {/* People list */}
          <div className="border-b border-line md:border-b-0 md:border-r">
            <div className="border-b border-line bg-page px-4 py-3 text-xs font-semibold uppercase tracking-wide text-muted">
              {tr('Conversations')}
            </div>
            <div className="max-h-48 divide-y divide-line overflow-y-auto md:max-h-[70vh]">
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
                      <span className="truncate text-sm font-medium text-ink">{tr(t.name)}</span>
                      <span className="shrink-0 text-[11px] tabular-nums text-muted">
                        {phone(t.phone)}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-1 text-xs text-muted">{tr(t.lastText)}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Messages pane */}
          <div className="flex min-w-0 flex-col">
            {activeThread ? (
              <>
                <div className="flex items-center justify-between border-b border-line bg-page px-4 py-3">
                  <div>
                    <p className="text-sm font-semibold text-ink">{tr(activeThread.name)}</p>
                    <p className="text-xs tabular-nums text-muted">{phone(activeThread.phone)}</p>
                  </div>
                  <span className="rounded border border-line bg-card px-2 py-0.5 text-xs text-muted">
                    {tr('Auto-refresh 5s')}
                  </span>
                </div>

                <div ref={chatRef} className="max-h-[60vh] min-h-72 flex-1 space-y-3 overflow-y-auto p-4">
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
                            <p className="break-words whitespace-pre-line">{msg.text}</p>
                            {msg.options?.length ? (
                              <p className="mt-1.5 text-xs text-butter/80">{msg.options.map((o) => o.title).join(' · ')}</p>
                            ) : null}
                            <div
                              className={`mt-1.5 flex items-center justify-end gap-2 text-[11px] ${
                                out ? 'text-butter/80' : 'text-muted'
                              }`}
                            >
                              <span>{dateTime(msg.created_at)}</span>
                              {out && msg.status ? (
                                <span className="capitalize">· {msg.status === 'saved' ? tr('Not sent (test)') : tr(msg.status)}</span>
                              ) : null}
                            </div>
                            {msg.error ? <p className="mt-1 text-xs">{msg.error}</p> : null}
                          </div>
                        </div>
                      );
                    })}
                </div>
                {mode === 'fake' ? (
                  <TestChat
                    key={activePhone}
                    phoneNumber={activePhone}
                    options={activeThread.messages.at(-1)?.options}
                    onSent={reload}
                  />
                ) : (
                  <div className="border-t border-line bg-page px-4 py-2.5 text-center text-xs text-muted">
                    {tr('Read-only WhatsApp log. Replies are logged automatically.')}
                  </div>
                )}
              </>
            ) : (
              <div className="flex flex-1 items-center justify-center p-6 text-sm text-muted">
                {tr('Select a conversation')}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </Page>
  );
}
