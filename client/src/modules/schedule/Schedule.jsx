import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import {
  Button,
  Empty,
  ErrorBox,
  Input,
  Loading,
  Page,
  Panel,
  Select,
  useToast,
} from '../../components/index.js';
import { api } from '../../lib/api.js';
import { date, time, todayISO } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';

const HOURS = Array.from({ length: 17 }, (_, i) => i + 5); // 5 AM to 9 PM

function shiftDay(iso, delta) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}

function hourLabel(h) {
  if (h === 12) return '12 PM';
  return h < 12 ? `${h} AM` : `${h - 12} PM`;
}

function toISTHour(iso) {
  const dt = new Date(iso);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(dt);
  const h = Number(parts.find((p) => p.type === 'hour')?.value ?? 0);
  const m = Number(parts.find((p) => p.type === 'minute')?.value ?? 0);
  return h + m / 60;
}

function toTimeInput(iso) {
  const dt = new Date(iso);
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(dt);
}

const BLOCK_STYLES = {
  job: 'bg-brand text-butter border-brand',
  leave: 'bg-warn text-white border-warn',
  repair: 'bg-bad text-white border-bad',
};

const TYPE_LABELS = {
  tractor: 'Tractor',
  rotavator: 'Rotavator',
  seed_drill: 'Seed Drill',
  harvester: 'Harvester',
  straw_reaper: 'Straw Reaper',
  operator: 'Operator',
};

export function Schedule() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [day, setDay] = useState(todayISO());

  const resourcesApi = useApi('/resources');
  const scheduleApi = useApi(`/schedule?date=${day}`, { every: 10000 });
  const confirmedBookingsApi = useApi('/bookings?status=confirmed');

  // Schedule / Edit job panel
  const [jobPanelOpen, setJobPanelOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState(null);
  const [bookingId, setBookingId] = useState(() => searchParams.get('booking') || '');
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('11:00');
  const [freeGroups, setFreeGroups] = useState([]);
  const [freeLoading, setFreeLoading] = useState(false);
  const [selectedResources, setSelectedResources] = useState({});
  const [savingJob, setSavingJob] = useState(false);

  // Block time panel
  const [blockOpen, setBlockOpen] = useState(false);
  const [blockResourceId, setBlockResourceId] = useState('');
  const [blockKind, setBlockKind] = useState('leave');
  const [blockStart, setBlockStart] = useState('13:00');
  const [blockEnd, setBlockEnd] = useState('16:00');
  const [blockNote, setBlockNote] = useState('');
  const [savingBlock, setSavingBlock] = useState(false);

  const confirmedBookings = (confirmedBookingsApi.data || []).filter(
    (b) => b.service?.price_per !== 'day'
  );

  // Auto-open if navigated with ?booking=ID
  useEffect(() => {
    const paramBooking = searchParams.get('booking');
    if (paramBooking) {
      setBookingId(paramBooking);
      setEditingEntry(null);
      setJobPanelOpen(true);
    }
  }, [searchParams]);

  const activeBooking = useMemo(() => {
    if (editingEntry) {
      return { id: editingEntry.booking_id, service: { id: 1 } };
    }
    return confirmedBookings.find((b) => String(b.id) === String(bookingId)) || null;
  }, [editingEntry, confirmedBookings, bookingId]);

  const loadFreeResources = async (svcId, d, st, et) => {
    if (!svcId || !st || !et || et <= st) {
      setFreeGroups([]);
      return;
    }
    setFreeLoading(true);
    try {
      const startISO = `${d}T${st}:00+05:30`;
      const endISO = `${d}T${et}:00+05:30`;
      const data = await api(
        'GET',
        `/free-resources?service_id=${svcId}&start=${encodeURIComponent(startISO)}&end=${encodeURIComponent(endISO)}`
      );
      setFreeGroups(data || []);
      const defaults = {};
      for (const group of data || []) {
        if (group.items?.length) defaults[group.type] = String(group.items[0].id);
      }
      setSelectedResources(defaults);
    } catch {
      setFreeGroups([]);
    } finally {
      setFreeLoading(false);
    }
  };

  useEffect(() => {
    if (!jobPanelOpen) return;
    if (editingEntry) {
      loadFreeResources(1, day, startTime, endTime);
    } else if (activeBooking?.service?.id) {
      loadFreeResources(activeBooking.service.id, day, startTime, endTime);
    }
  }, [jobPanelOpen, editingEntry, activeBooking?.service?.id, day, startTime, endTime]);

  const closeJobPanel = () => {
    setJobPanelOpen(false);
    setEditingEntry(null);
    if (searchParams.has('booking')) {
      const next = new URLSearchParams(searchParams);
      next.delete('booking');
      setSearchParams(next, { replace: true });
    }
  };

  const handleSaveJob = async (e) => {
    e.preventDefault();
    const resourceIds = Object.values(selectedResources).filter(Boolean).map(Number);
    if (!resourceIds.length) {
      toast('Select free machines and operator', 'bad');
      return;
    }
    const startISO = `${day}T${startTime}:00+05:30`;
    const endISO = `${day}T${endTime}:00+05:30`;

    setSavingJob(true);
    try {
      if (editingEntry) {
        await api('PUT', `/jobs/${editingEntry.booking_id}`, {
          resource_ids: resourceIds,
          start: startISO,
          end: endISO,
        });
        toast('Job rescheduled');
      } else {
        if (!bookingId) {
          toast('Select a booking', 'bad');
          setSavingJob(false);
          return;
        }
        await api('POST', '/jobs', {
          booking_id: Number(bookingId),
          resource_ids: resourceIds,
          start: startISO,
          end: endISO,
        });
        toast('Job scheduled');
      }
      closeJobPanel();
      scheduleApi.reload();
      confirmedBookingsApi.reload();
    } catch (err) {
      toast(err.message || 'Already booked', 'bad');
      if (err.status === 409) {
        // Reload free resources while keeping chosen time
        const svcId = editingEntry ? 1 : activeBooking?.service?.id;
        if (svcId) loadFreeResources(svcId, day, startTime, endTime);
      }
    } finally {
      setSavingJob(false);
    }
  };

  const handleSaveBlock = async (e) => {
    e.preventDefault();
    if (!blockResourceId) {
      toast('Select a resource', 'bad');
      return;
    }
    setSavingBlock(true);
    try {
      await api('POST', '/schedule/block', {
        resource_id: Number(blockResourceId),
        kind: blockKind,
        start: `${day}T${blockStart}:00+05:30`,
        end: `${day}T${blockEnd}:00+05:30`,
        note: blockNote.trim(),
      });
      toast('Time blocked');
      setBlockOpen(false);
      setBlockNote('');
      scheduleApi.reload();
    } catch (err) {
      toast(err.message || 'Could not block time', 'bad');
    } finally {
      setSavingBlock(false);
    }
  };

  const resources = resourcesApi.data || [];
  const entries = scheduleApi.data || [];

  const openEditJob = (entry) => {
    if (entry.kind !== 'job' || !entry.booking_id) return;
    setEditingEntry(entry);
    setStartTime(toTimeInput(entry.starts_at));
    setEndTime(toTimeInput(entry.ends_at));
    setJobPanelOpen(true);
  };

  return (
    <Page
      title="Schedule"
      actions={
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setBlockOpen(true)}>Block time</Button>
          <Button
            kind="main"
            onClick={() => {
              setEditingEntry(null);
              setJobPanelOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Schedule job
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Date navigation + legend */}
        <div className="flex flex-col gap-3 rounded-lg border border-line bg-card p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Button onClick={() => setDay((d) => shiftDay(d, -1))} aria-label="Previous day">
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </Button>
            <span className="min-w-36 text-center text-sm font-semibold text-ink">{date(day)}</span>
            <Button onClick={() => setDay((d) => shiftDay(d, 1))} aria-label="Next day">
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
            {day !== todayISO() ? (
              <Button onClick={() => setDay(todayISO())}>Today</Button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-brand" aria-hidden="true" /> Job
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-warn" aria-hidden="true" /> Leave
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-bad" aria-hidden="true" /> Repair
            </span>
          </div>
        </div>

        {resourcesApi.loading || scheduleApi.loading ? <Loading /> : null}
        {resourcesApi.error || scheduleApi.error ? (
          <ErrorBox
            error={resourcesApi.error || scheduleApi.error}
            onRetry={() => {
              resourcesApi.reload();
              scheduleApi.reload();
            }}
          />
        ) : null}

        {!resourcesApi.loading && !scheduleApi.loading && !resourcesApi.error && !scheduleApi.error ? (
          <>
            {/* Desktop day board */}
            <div className="hidden overflow-x-auto rounded-lg border border-line bg-card md:block">
              <div className="min-w-[980px]">
                {/* Header row */}
                <div className="grid grid-cols-[200px_1fr] border-b border-line bg-page">
                  <div className="px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted">
                    Resource
                  </div>
                  <div className="grid grid-cols-[repeat(17,minmax(0,1fr))] divide-x divide-line">
                    {HOURS.map((h) => (
                      <div key={h} className="py-2.5 text-center text-[11px] tabular-nums text-muted">
                        {hourLabel(h)}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Resource rows */}
                <div className="divide-y divide-line">
                  {resources.map((res) => {
                    const rowEntries = entries.filter((e) => e.resource_id === res.id);
                    return (
                      <div key={res.id} className="grid grid-cols-[200px_1fr]">
                        <div className="border-r border-line px-4 py-3">
                          <p className="truncate text-sm font-medium text-ink">{res.name}</p>
                          <p className="text-xs text-muted">{TYPE_LABELS[res.type] || res.type}</p>
                        </div>
                        <div className="relative h-14">
                          <div className="grid h-full grid-cols-[repeat(17,minmax(0,1fr))] divide-x divide-line/60">
                            {HOURS.map((h) => (
                              <div key={h} />
                            ))}
                          </div>
                          {rowEntries.map((entry) => {
                            const startH = Math.max(5, toISTHour(entry.starts_at));
                            const endH = Math.min(22, toISTHour(entry.ends_at));
                            const leftPct = ((startH - 5) / 17) * 100;
                            const widthPct = Math.max(4, ((endH - startH) / 17) * 100);
                            const cls = BLOCK_STYLES[entry.kind] || BLOCK_STYLES.job;
                            return (
                              <button
                                key={entry.id}
                                type="button"
                                onClick={() => openEditJob(entry)}
                                style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                                title={`${entry.label} (${time(entry.starts_at)}–${time(entry.ends_at)})`}
                                className={`absolute top-2 bottom-2 truncate rounded border px-2 text-left text-xs font-medium ${cls} ${
                                  entry.kind === 'job' ? 'cursor-pointer hover:opacity-90' : 'cursor-default'
                                }`}
                              >
                                {entry.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Mobile list view */}
            <div className="space-y-3 md:hidden">
              {resources.map((res) => {
                const rowEntries = entries
                  .filter((e) => e.resource_id === res.id)
                  .sort((a, b) => String(a.starts_at).localeCompare(String(b.starts_at)));
                return (
                  <div key={res.id} className="rounded-lg border border-line bg-card p-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-ink">{res.name}</p>
                      <span className="text-xs text-muted">{TYPE_LABELS[res.type] || res.type}</span>
                    </div>
                    {rowEntries.length === 0 ? (
                      <p className="mt-2 text-xs text-muted">Free all day</p>
                    ) : (
                      <div className="mt-3 space-y-2">
                        {rowEntries.map((entry) => (
                          <button
                            key={entry.id}
                            type="button"
                            onClick={() => openEditJob(entry)}
                            className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-xs font-medium ${
                              BLOCK_STYLES[entry.kind] || BLOCK_STYLES.job
                            }`}
                          >
                            <span className="truncate">{entry.label}</span>
                            <span className="shrink-0 tabular-nums">
                              {time(entry.starts_at)} – {time(entry.ends_at)}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        ) : null}
      </div>

      {/* Schedule / Reschedule Job Panel */}
      <Panel
        open={jobPanelOpen}
        title={editingEntry ? `Reschedule ${editingEntry.label}` : 'Schedule booking'}
        onClose={closeJobPanel}
      >
        <form onSubmit={handleSaveJob} className="space-y-4">
          {!editingEntry ? (
            confirmedBookings.length > 0 ? (
              <Select
                label="Confirmed booking"
                placeholder="Choose a booking"
                value={bookingId}
                onChange={(e) => setBookingId(e.target.value)}
                options={confirmedBookings.map((b) => ({
                  value: String(b.id),
                  label: `${b.booking_no} · ${b.farmer?.name} (${b.service?.name})`,
                }))}
              />
            ) : (
              <Empty
                title="No confirmed machine bookings"
                text="Confirm a booking in the Bookings tab before scheduling it."
              />
            )
          ) : null}

          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Start time"
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
            />
            <Input
              label="End time"
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
            />
          </div>

          {freeLoading ? <p className="text-sm text-muted">Finding free machines & operators...</p> : null}

          {!freeLoading && freeGroups.length > 0 ? (
            <div className="space-y-3 rounded-lg border border-line bg-page p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                Free resources (least used first)
              </p>
              {freeGroups.map((group) => (
                <Select
                  key={group.type}
                  label={TYPE_LABELS[group.type] || group.type}
                  value={selectedResources[group.type] || ''}
                  onChange={(e) =>
                    setSelectedResources((prev) => ({ ...prev, [group.type]: e.target.value }))
                  }
                  options={group.items.map((it) => ({
                    value: String(it.id),
                    label: `${it.name} (${it.hours_used} hrs used)`,
                  }))}
                />
              ))}
            </div>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={closeJobPanel}>Cancel</Button>
            <Button kind="main" type="submit" loading={savingJob}>
              {editingEntry ? 'Save new time' : 'Confirm schedule'}
            </Button>
          </div>
        </form>
      </Panel>

      {/* Block Time Panel */}
      <Panel open={blockOpen} title="Block time" onClose={() => setBlockOpen(false)}>
        <form onSubmit={handleSaveBlock} className="space-y-4">
          <Select
            label="Machine or operator"
            placeholder="Select resource"
            value={blockResourceId}
            onChange={(e) => setBlockResourceId(e.target.value)}
            options={resources.map((r) => ({
              value: String(r.id),
              label: `${r.name} (${TYPE_LABELS[r.type] || r.type})`,
            }))}
          />
          <Select
            label="Reason"
            value={blockKind}
            onChange={(e) => setBlockKind(e.target.value)}
            options={[
              { value: 'leave', label: 'Operator leave' },
              { value: 'repair', label: 'Machine repair' },
            ]}
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Start time"
              type="time"
              value={blockStart}
              onChange={(e) => setBlockStart(e.target.value)}
            />
            <Input
              label="End time"
              type="time"
              value={blockEnd}
              onChange={(e) => setBlockEnd(e.target.value)}
            />
          </div>
          <Input
            label="Note"
            placeholder="Short reason..."
            value={blockNote}
            onChange={(e) => setBlockNote(e.target.value)}
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={() => setBlockOpen(false)}>Cancel</Button>
            <Button kind="main" type="submit" loading={savingBlock}>
              Block time
            </Button>
          </div>
        </form>
      </Panel>
    </Page>
  );
}
