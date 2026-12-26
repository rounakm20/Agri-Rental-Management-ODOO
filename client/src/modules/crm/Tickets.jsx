import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { Plus, Search } from 'lucide-react';
import {
  Button,
  Empty,
  ErrorBox,
  Input,
  Loading,
  Page,
  Panel,
  Select,
  Status,
  Table,
  Tabs,
  TextArea,
  useToast,
} from '../../components/index.js';
import { api, REAL_STAFF_BOOKINGS } from '../../lib/api.js';
import { NAME_MAX, typedName, typedPhone } from '../../lib/limits.js';
import { cleanPhone, date, dateTime, fullAddress, money, phone, todayISO } from '../../lib/format.js';
import { tr, useAppLang } from '../../lib/lang.js';
import { useApi } from '../../lib/useApi.js';
import { followUpsChanged } from './FollowUpBell.jsx';

const REAL = { real: REAL_STAFF_BOOKINGS };

function addDays(base, days) {
  const [y, m, d] = base.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

const SOURCE_OPTIONS = [
  { value: 'call', label: 'Call' },
  { value: 'missed_call', label: 'Missed call' },
];

const REASON_OPTIONS = [
  { value: 'booking', label: 'Booking' },
  { value: 'payment', label: 'Payment' },
  { value: 'complaint', label: 'Complaint' },
];

const SOURCE_LABELS = {
  call: 'Call',
  missed_call: 'Missed call',
  whatsapp: 'WhatsApp',
  website: 'Website',
};

// 'Voice note: /uploads/x.ogg' gets a player
function NoteText({ note }) {
  const link = /\/uploads\/[\w.-]+/.exec(note)?.[0];
  if (!link) return <p className="text-sm break-words whitespace-pre-line text-ink">{note}</p>;
  return (
    <div className="space-y-2">
      <p className="text-sm text-ink">{note.replace(link, '')}</p>
      <audio controls src={link} className="w-full" />
    </div>
  );
}

// For a farmer who calls and forgot the PIN
function FarmerPin({ phoneNumber }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [pin, setPin] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async (e) => {
    e.preventDefault();
    if (!/^\d{4,6}$/.test(pin)) {
      toast('Enter a 4 to 6 digit PIN', 'bad');
      return;
    }
    setSaving(true);
    try {
      await api('POST', '/farmers/reset-pin', { phone: phoneNumber, pin }, REAL);
      toast('New PIN saved. Tell it to the farmer.');
      setPin('');
      setOpen(false);
    } catch (err) {
      toast(err.message || 'Could not save the PIN', 'bad');
    } finally {
      setSaving(false);
    }
  };

  if (!open) {
    return (
      <Button className="w-full" onClick={() => setOpen(true)}>
       {tr('Reset farmer PIN')}
      </Button>
    );
  }
  return (
    <form onSubmit={save} className="space-y-3 rounded-lg border border-line bg-page p-4">
      <Input
        label="New PIN for the farmer"
        inputMode="numeric"
        maxLength={6}
        value={pin}
        onChange={(e) => setPin(e.target.value.trim())}
        hint="Only when the farmer is calling from this number. It logs them out everywhere."
      />
      <div className="flex justify-end gap-2">
        <Button onClick={() => setOpen(false)}>{tr('Cancel')}</Button>
        <Button kind="main" type="submit" loading={saving}>
         {tr('Save new PIN')}
        </Button>
      </div>
    </form>
  );
}

export function Tickets() {
  useAppLang();
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [tab, setTab] = useState('due');
  const [search, setSearch] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const [selectedId, setSelectedId] = useState(() => {
    const id = Number(searchParams.get('ticket'));
    return Number.isFinite(id) && id > 0 ? id : null;
  });

  // Sync query param ?ticket=ID when bell navigates
  useEffect(() => {
    const id = Number(searchParams.get('ticket'));
    if (Number.isFinite(id) && id > 0) {
      setSelectedId(id);
    }
  }, [searchParams]);

  const query = useMemo(() => {
    const sp = new URLSearchParams();
    sp.set('status', tab);
    if (search.trim()) sp.set('search', search.trim());
    return `/tickets?${sp.toString()}`;
  }, [tab, search]);

  const ticketsApi = useApi(query, { ...REAL, every: REAL_STAFF_BOOKINGS ? 30000 : 0 });

  // Add call form state
  const [callPhone, setCallPhone] = useState('');
  const [callSource, setCallSource] = useState('call');
  const [callReason, setCallReason] = useState('booking');
  const [callName, setCallName] = useState('');
  const [callNote, setCallNote] = useState('');
  const [callFollowUp, setCallFollowUp] = useState(() => addDays(todayISO(), 3));
  const [farmerLookup, setFarmerLookup] = useState({ loading: false, checked: false, farmer: null });
  const [savingCall, setSavingCall] = useState(false);

  // Lookup farmer at 10 digits
  useEffect(() => {
    const digits = cleanPhone(callPhone);
    if (digits.length !== 10) {
      setFarmerLookup({ loading: false, checked: false, farmer: null });
      return undefined;
    }

    let cancelled = false;
    setFarmerLookup({ loading: true, checked: false, farmer: null });
    api('GET', `/farmers?phone=${digits}`, undefined, REAL)
      .then((farmer) => {
        if (cancelled) return;
        setFarmerLookup({ loading: false, checked: true, farmer });
        if (farmer?.name) setCallName(farmer.name);
      })
      .catch(() => {
        if (cancelled) return;
        setFarmerLookup({ loading: false, checked: false, farmer: null });
      });

    return () => {
      cancelled = true;
    };
  }, [callPhone]);

  const resetCallForm = () => {
    setCallPhone('');
    setCallSource('call');
    setCallReason('booking');
    setCallName('');
    setCallNote('');
    setCallFollowUp(addDays(todayISO(), 3));
    setFarmerLookup({ loading: false, checked: false, farmer: null });
  };

  const handleSaveCall = async (e) => {
    e.preventDefault();
    const digits = cleanPhone(callPhone);
    if (digits.length !== 10) {
      toast('Enter a 10-digit phone number', 'bad');
      return;
    }
    if (callSource !== 'missed_call' && !farmerLookup.farmer && !callName.trim()) {
      toast('Enter caller name for a new customer', 'bad');
      return;
    }

    setSavingCall(true);
    try {
      await api('POST', '/tickets', {
        phone: digits,
        name: callName.trim(),
        reason: callReason,
        source: callSource,
        note: callNote.trim(),
        follow_up_on: callFollowUp,
      }, REAL);
      toast(tr('Call saved. Reminder on {date}', { date: date(callFollowUp) }));
      followUpsChanged();
      setTab(callFollowUp <= todayISO() ? 'due' : 'open'); // where the new ticket is
      setAddOpen(false);
      resetCallForm();
      ticketsApi.reload();
    } catch (err) {
      toast(err.message || 'Could not save call', 'bad');
    } finally {
      setSavingCall(false);
    }
  };

  // Ticket detail state
  const detailApi = useApi(selectedId ? `/tickets/${selectedId}` : null, REAL);
  const [noteText, setNoteText] = useState('');
  const [noteNext, setNoteNext] = useState('follow_up');
  const [followUpOn, setFollowUpOn] = useState(() => addDays(todayISO(), 3));
  const [savingNote, setSavingNote] = useState(false);

  const closeDetail = () => {
    setSelectedId(null);
    setNoteText('');
    setNoteNext('follow_up');
    setFollowUpOn(addDays(todayISO(), 3));
    if (searchParams.has('ticket')) {
      const next = new URLSearchParams(searchParams);
      next.delete('ticket');
      setSearchParams(next, { replace: true });
    }
  };

  const handleAddNote = async (e) => {
    e.preventDefault();
    if (!selectedId) return;
    if (!noteText.trim()) {
      toast('Write a note first', 'bad');
      return;
    }

    setSavingNote(true);
    try {
      await api('POST', `/tickets/${selectedId}/notes`, {
        note: noteText.trim(),
        next: noteNext,
        follow_up_on: noteNext === 'follow_up' ? followUpOn : null,
      }, REAL);
      followUpsChanged();
      toast(noteNext === 'close' ? 'Ticket closed' : 'Note saved');
      setNoteText('');
      detailApi.reload();
      ticketsApi.reload();
    } catch (err) {
      toast(err.message || 'Could not save note', 'bad');
    } finally {
      setSavingNote(false);
    }
  };

  const columns = [
    { key: 'name', label: 'Name', render: (row) => <span className="font-medium text-ink">{tr(row.name)}</span> },
    { key: 'phone', label: 'Phone', render: (row) => <span className="tabular-nums">{phone(row.phone)}</span> },
    {
      key: 'customer',
      label: 'Customer',
      render: (row) => (
        <span className="inline-flex items-center rounded border border-line bg-page px-2 py-0.5 text-xs font-medium text-ink">
          {row.existing_customer ? tr('Existing') : tr('New')}
        </span>
      ),
    },
    {
      key: 'reason',
      label: 'Reason',
      render: (row) => <span className="capitalize">{tr(row.reason)}</span>,
    },
    {
      key: 'source',
      label: 'Source',
      render: (row) => tr(SOURCE_LABELS[row.source] || row.source),
    },
    {
      key: 'follow_up_on',
      label: 'Follow-up',
      render: (row) => (row.follow_up_on ? date(row.follow_up_on) : '—'),
    },
    {
      key: 'last_note',
      label: 'Last note',
      render: (row) => <span className="line-clamp-1 max-w-xs text-muted">{row.last_note || '—'}</span>,
    },
  ];

  const ticket = detailApi.data;

  return (
    <Page
      title="Tickets"
      actions={
        <Button kind="main" onClick={() => setAddOpen(true)}>
          <Plus className="h-4 w-4" aria-hidden="true" />
         {tr('Add call')}
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Tabs
            value={tab}
            onChange={setTab}
            items={[
              { value: 'due', label: 'Due now' },
              { value: 'open', label: 'Open' },
              { value: 'closed', label: 'Closed' },
            ]}
          />
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tr('Search name or phone...')}
              aria-label={tr('Search tickets by name or phone')}
              className="block min-h-11 w-full rounded-lg border border-line bg-card py-2 pl-9 pr-3 text-sm text-ink placeholder:text-muted/70 md:min-h-10"
            />
          </div>
        </div>

        <Table
          columns={columns}
          rows={ticketsApi.data || []}
          loading={ticketsApi.loading}
          error={ticketsApi.error}
          onRetry={ticketsApi.reload}
          onRowClick={(row) => setSelectedId(row.id)}
          empty={
            <Empty
              title="No tickets in this view"
              text="Add a new call or switch tabs to see other tickets."
            />
          }
        />
      </div>

      {/* Add Call Panel */}
      <Panel
        open={addOpen}
        title="Add call"
        onClose={() => {
          setAddOpen(false);
          resetCallForm();
        }}
      >
        <form onSubmit={handleSaveCall} className="space-y-4">
          <Input
            label="Phone number (10 digits)"
            inputMode="numeric"
            placeholder="9826100011"
            value={callPhone}
            onChange={(e) => setCallPhone(typedPhone(e.target.value))}
            hint="Enter 10 digits to check existing customers."
          />

          {farmerLookup.loading ? <p className="text-sm text-muted">{tr('Checking customer...')}</p> : null}

          {farmerLookup.checked && farmerLookup.farmer ? (
            <div className="space-y-2 rounded-lg border border-brand bg-page p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-brand">
                 {tr('Existing customer')}
                </span>
                <span className="text-xs text-muted">{farmerLookup.farmer.village}</span>
              </div>
              <p className="text-sm font-semibold text-ink">{farmerLookup.farmer.name}</p>
              <div className="grid gap-1 text-xs text-muted">
                <p>{tr('Address:')}{' '}{fullAddress(farmerLookup.farmer.address, farmerLookup.farmer.village)}</p>
                <p>
                 {tr('Saved fields:')}:{' '}
                  {farmerLookup.farmer.fields?.length
                    ? farmerLookup.farmer.fields.map((f) => `${f.name} (${tr('{n} ac', { n: f.acres })})`).join(', ')
                    : tr('None')}
                </p>
                <p>
                 {tr('Last booking:')}:{' '}
                  {farmerLookup.farmer.last_booking
                    ? `${farmerLookup.farmer.last_booking.booking_no} · ${tr(farmerLookup.farmer.last_booking.service)}`
                    : tr('None')}
                </p>
                <p className={`tabular-nums ${farmerLookup.farmer.pending_amount > 0 ? 'text-sm text-warn' : ''}`}>
                 {tr('Pending payment:')}{' '}<strong>{money(farmerLookup.farmer.pending_amount)}</strong>
                </p>
              </div>
            </div>
          ) : null}

          {farmerLookup.checked && !farmerLookup.farmer ? (
            <div className="rounded-lg border border-line bg-page px-4 py-3">
              <span className="text-xs font-semibold uppercase tracking-wide text-warn">
               {tr('New customer')}
              </span>
              <p className="mt-0.5 text-xs text-muted">
                {callSource === 'missed_call'
                  ? tr('Phone number alone is enough for a missed call.')
                  : tr('Enter the caller name below.')}
              </p>
            </div>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <Select
              label="Source"
              value={callSource}
              onChange={(e) => setCallSource(e.target.value)}
              options={SOURCE_OPTIONS}
            />
            <Select
              label="Reason"
              value={callReason}
              onChange={(e) => setCallReason(e.target.value)}
              options={REASON_OPTIONS}
            />
          </div>

          {!farmerLookup.farmer ? (
            <Input
              label={callSource === 'missed_call' ? 'Name (optional)' : 'Caller name'}
              placeholder="Enter full name"
              value={callName}
              maxLength={NAME_MAX}
              onChange={(e) => setCallName(typedName(e.target.value))}
            />
          ) : null}

          <TextArea
            label={callSource === 'missed_call' ? 'Note (optional)' : 'Note'}
            placeholder="What did the farmer ask about?"
            value={callNote}
            onChange={(e) => setCallNote(e.target.value)}
          />

          <Input
            label="Remind me on"
            type="date"
            min={todayISO()}
            value={callFollowUp}
            onChange={(e) => setCallFollowUp(e.target.value || addDays(todayISO(), 3))}
            hint="The bell shows it on this day. Normally after 3 days."
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button
              onClick={() => {
                setAddOpen(false);
                resetCallForm();
              }}
            >
             {tr('Cancel')}
            </Button>
            <Button kind="main" type="submit" loading={savingCall}>
             {tr('Save call')}
            </Button>
          </div>
        </form>
      </Panel>

      {/* Ticket Detail Panel */}
      <Panel open={Boolean(selectedId)} title={ticket ? tr('Ticket #{id}', { id: ticket.id }) : 'Ticket'} onClose={closeDetail}>
        {detailApi.loading ? <Loading /> : null}
        {detailApi.error ? <ErrorBox error={detailApi.error} onRetry={detailApi.reload} /> : null}

        {ticket ? (
          <div className="space-y-6">
            <div className="space-y-2 rounded-lg border border-line bg-page p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-ink">{tr(ticket.name)}</h3>
                  <p className="text-sm tabular-nums text-muted">{phone(ticket.phone)}</p>
                </div>
                <Status value={ticket.status} />
              </div>
              <div className="flex flex-wrap gap-2 pt-1 text-xs text-muted">
                <span className="rounded border border-line bg-card px-2 py-0.5 text-ink">
                  {ticket.existing_customer ? tr('Existing customer') : tr('New customer')}
                </span>
                <span className="rounded border border-line bg-card px-2 py-0.5 capitalize text-ink">
                  {tr(ticket.reason)}
                </span>
                <span className="rounded border border-line bg-card px-2 py-0.5 text-ink">
                  {tr(SOURCE_LABELS[ticket.source] || ticket.source)}
                </span>
              </div>
              {ticket.follow_up_on ? (
                <p className="pt-1 text-xs text-muted">
                 {tr('Next follow-up:')}{' '}<span className="font-medium text-ink">{date(ticket.follow_up_on)}</span>
                </p>
              ) : null}
            </div>

            <div>
              <Button
                className="w-full"
                onClick={() => navigate(`/app/bookings?new=1&ticket=${ticket.id}&phone=${ticket.phone}`)}
              >
               {tr('Make booking')}
              </Button>
            </div>
            {ticket.has_account ? <FarmerPin key={ticket.id} phoneNumber={ticket.phone} /> : null}

            <div className="space-y-3">
              <h4 className="text-sm font-semibold text-ink">{tr('Notes history')}</h4>
              {ticket.notes?.length ? (
                <div className="space-y-2">
                  {ticket.notes.map((n) => (
                    <div key={n.id} className="rounded-lg border border-line bg-card p-3">
                      <NoteText note={n.note} />
                      <p className="mt-1 text-xs text-muted">{dateTime(n.created_at)}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted">{tr('No notes yet.')}</p>
              )}
            </div>

            <form onSubmit={handleAddNote} className="space-y-4 border-t border-line pt-4">
              <h4 className="text-sm font-semibold text-ink">{tr('Add note')}</h4>
              <TextArea
                label="Note"
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder="Write summary of the call or update..."
              />

              <div className="grid gap-2 sm:grid-cols-2">
                <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-card px-3 py-2.5 text-sm">
                  <input
                    type="radio"
                    name="noteNext"
                    value="follow_up"
                    checked={noteNext === 'follow_up'}
                    onChange={() => setNoteNext('follow_up')}
                    className="accent-brand"
                  />
                  <span>{tr('Follow up again')}</span>
                </label>
                <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-line bg-card px-3 py-2.5 text-sm">
                  <input
                    type="radio"
                    name="noteNext"
                    value="close"
                    checked={noteNext === 'close'}
                    onChange={() => setNoteNext('close')}
                    className="accent-brand"
                  />
                  <span>{tr('Close ticket')}</span>
                </label>
              </div>

              {noteNext === 'follow_up' ? (
                <Input
                  label="Follow-up date"
                  type="date"
                  min={todayISO()}
                  value={followUpOn}
                  onChange={(e) => setFollowUpOn(e.target.value)}
                />
              ) : null}

              <Button kind="main" type="submit" loading={savingNote} className="w-full">
                {noteNext === 'close' ? tr('Save note & close') : tr('Save note')}
              </Button>
            </form>
          </div>
        ) : null}
      </Panel>
    </Page>
  );
}
