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
import { api, REAL_STAFF_BOOKINGS } from '../../lib/api.js';
import { date, time, todayISO } from '../../lib/format.js';
import { tr, useAppLang } from '../../lib/lang.js';
import { useApi } from '../../lib/useApi.js';

// Saved bookings and schedule from the database, when real login and booking are on
const REAL = { real: REAL_STAFF_BOOKINGS };

const HOURS = Array.from({ length: 17 }, (_, i) => i + 5); // 5 AM to 9 PM

function shiftDay(iso, delta) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
}

function hourLabel(h) {
  if (h === 12) return '12 PM';
  return h < 12 ? `${h} AM` : `${h - 12} PM`;
}

// Hours since midnight of the shown day. Below 0 or above 24 on another day.
function hourOnDay(iso, day) {
  return (new Date(iso) - new Date(`${day}T00:00:00+05:30`)) / 3600000;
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

// A kind of machine the owner added has only its short name, such as 'thresher'
const typeName = (type) => tr(TYPE_LABELS[type] || type.charAt(0).toUpperCase() + type.slice(1).replace(/_/g, ' '));

export function Schedule() {
  useAppLang();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [day, setDay] = useState(todayISO());

  const resourcesApi = useApi('/resources', REAL);
  const scheduleApi = useApi(`/schedule?date=${day}`, { ...REAL, every: 10000 });
  const confirmedBookingsApi = useApi('/bookings?status=confirmed', REAL);

  // Schedule / Edit job panel
  const [jobPanelOpen, setJobPanelOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState(null);
  const [bookingId, setBookingId] = useState(() => searchParams.get('booking') || '');
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('11:00');
  const [selectedResources, setSelectedResources] = useState({});
  const [savingJob, setSavingJob] = useState(false);

  const editingApi = useApi(editingEntry ? `/bookings/${editingEntry.booking_id}` : null, REAL);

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
      return editingApi.data?.id === editingEntry.booking_id ? editingApi.data : null;
    }
    return confirmedBookings.find((b) => String(b.id) === String(bookingId)) || null;
  }, [editingEntry, editingApi.data, confirmedBookings, bookingId]);

  // The board follows the day the farmer wants
  const wantedOn = editingEntry ? null : activeBooking?.wanted_on;
  useEffect(() => {
    if (wantedOn && wantedOn >= todayISO()) setDay(wantedOn);
  }, [activeBooking?.id, wantedOn]);

  const serviceId = activeBooking?.service?.id;
  const freeQuery = new URLSearchParams({
    service_id: serviceId ?? '',
    start: `${day}T${startTime}:00+05:30`,
    end: `${day}T${endTime}:00+05:30`,
    ...(editingEntry && { booking_id: editingEntry.booking_id }),
  });
  const canSearch = jobPanelOpen && serviceId && startTime && endTime && endTime > startTime;
  const freeApi = useApi(canSearch ? `/free-resources?${freeQuery}` : null, REAL);
  const freeGroups = (!freeApi.loading && !freeApi.error && freeApi.data) || [];

  // Keep what was chosen if it is still free, then the job's own machine, then the least used
  useEffect(() => {
    if (!freeApi.data) return;
    setSelectedResources((prev) => {
      const next = {};
      for (const { type, items } of freeApi.data) {
        const isFree = (id) => items.some((it) => String(it.id) === String(id));
        const own = activeBooking?.resources?.find((r) => r.type === type)?.id;
        const id = [prev[type], own].find(isFree) ?? items[0]?.id;
        if (id) next[type] = String(id);
      }
      return next;
    });
  }, [freeApi.data]);

  const closeJobPanel = () => {
    setJobPanelOpen(false);
    setEditingEntry(null);
    setBookingId('');
    setSelectedResources({});
    if (searchParams.has('booking')) {
      const next = new URLSearchParams(searchParams);
      next.delete('booking');
      setSearchParams(next, { replace: true });
    }
  };

  const handleSaveJob = async (e) => {
    e.preventDefault();
    const resourceIds = freeGroups.map((g) => Number(selectedResources[g.type]));
    if (!resourceIds.length || resourceIds.some((id) => !id)) {
      toast('Choose a booking and a time when everything is free', 'bad');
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
        }, REAL);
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
        }, REAL);
        toast('Job scheduled');
      }
      closeJobPanel();
      scheduleApi.reload();
      confirmedBookingsApi.reload();
    } catch (err) {
      toast(err.message || 'Already booked', 'bad');
      if (err.status === 409) {
        // Someone else was faster. Show what is still free at this time.
        freeApi.reload();
        scheduleApi.reload();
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
      }, REAL);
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
          <Button onClick={() => setBlockOpen(true)}>{tr('Block time')}</Button>
          <Button
            kind="main"
            onClick={() => {
              setEditingEntry(null);
              setJobPanelOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            {tr('Schedule job')}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Date navigation + legend */}
        <div className="flex flex-col gap-3 rounded-lg border border-line bg-card p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Button onClick={() => setDay((d) => shiftDay(d, -1))} aria-label={tr('Previous day')}>
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </Button>
            <span className="min-w-36 text-center text-sm font-semibold text-ink">{date(day)}</span>
            <Button onClick={() => setDay((d) => shiftDay(d, 1))} aria-label={tr('Next day')}>
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
            {day !== todayISO() ? (
              <Button onClick={() => setDay(todayISO())}>{tr('Today')}</Button>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-brand" aria-hidden="true" />{' '}{tr('Job')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-warn" aria-hidden="true" />{' '}{tr('Leave')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-bad" aria-hidden="true" />{' '}{tr('Repair')}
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
                    {tr('Resource')}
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
                          <p className="text-xs text-muted">{typeName(res.type)}</p>
                        </div>
                        <div className="relative h-14">
                          <div className="grid h-full grid-cols-[repeat(17,minmax(0,1fr))] divide-x divide-line/60">
                            {HOURS.map((h) => (
                              <div key={h} />
                            ))}
                          </div>
                          {rowEntries.map((entry) => {
                            const startH = Math.min(21, Math.max(5, hourOnDay(entry.starts_at, day)));
                            const endH = Math.min(22, hourOnDay(entry.ends_at, day));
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
                                {tr(entry.label)}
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
                      <span className="text-xs text-muted">{typeName(res.type)}</span>
                    </div>
                    {rowEntries.length === 0 ? (
                      <p className="mt-2 text-xs text-muted">{tr('Free all day')}</p>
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
                            <span className="truncate">{tr(entry.label)}</span>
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
        title={editingEntry ? tr('Reschedule {name}', { name: editingEntry.label }) : 'Schedule booking'}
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
                  label: `${b.booking_no} · ${b.farmer?.name} (${tr(b.service?.name)})`,
                }))}
              />
            ) : (
              <Empty
                title="No confirmed machine bookings"
                text="Confirm a booking in the Bookings tab before scheduling it."
              />
            )
          ) : null}

          <Input
            label="Date"
            type="date"
            value={day}
            onChange={(e) => setDay(e.target.value || todayISO())}
            hint={activeBooking ? tr('Farmer wants {date}', { date: date(activeBooking.wanted_on) }) : undefined}
          />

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
              error={startTime && endTime && endTime <= startTime ? 'Must be after the start' : undefined}
            />
          </div>

          {freeApi.error ? <ErrorBox error={freeApi.error} onRetry={freeApi.reload} /> : null}
          {freeApi.loading ? <p className="text-sm text-muted">{tr('Finding free machines & operators...')}</p> : null}

          {freeGroups.length > 0 ? (
            <div className="space-y-3 rounded-lg border border-line bg-page p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                {tr('Free resources (least used first)')}
              </p>
              {freeGroups.map((group) => (
                <Select
                  key={group.type}
                  label={typeName(group.type)}
                  value={selectedResources[group.type] || ''}
                  error={group.items.length ? undefined : 'None free at this time'}
                  onChange={(e) =>
                    setSelectedResources((prev) => ({ ...prev, [group.type]: e.target.value }))
                  }
                  options={group.items.map((it) => ({
                    value: String(it.id),
                    label: tr('{name} ({n} hrs used)', { name: it.name, n: it.hours_used }),
                  }))}
                />
              ))}
            </div>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={closeJobPanel}>{tr('Cancel')}</Button>
            <Button kind="main" type="submit" loading={savingJob} disabled={freeApi.loading}>
              {editingEntry ? tr('Save new time') : tr('Confirm schedule')}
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
              label: `${r.name} (${typeName(r.type)})`,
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
            <Button onClick={() => setBlockOpen(false)}>{tr('Cancel')}</Button>
            <Button kind="main" type="submit" loading={savingBlock}>
              {tr('Block time')}
            </Button>
          </div>
        </form>
      </Panel>
    </Page>
  );
}
