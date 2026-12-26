import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { ArrowUp, Plus } from 'lucide-react';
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
import { cleanPhone, date, dateTime, money, number, phone, todayISO } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';

const SOURCE_LABELS = {
  website: 'Website',
  call: 'Call',
  missed_call: 'Missed call',
  whatsapp: 'WhatsApp',
};

// Bookings from the database. Tools, moving up the queue and booking by phone are not
// in the backend yet, so those buttons are hidden with real data.
const REAL = { real: REAL_STAFF_BOOKINGS };

export function Bookings() {
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [tab, setTab] = useState('requested');
  const [serviceFilter, setServiceFilter] = useState('');
  const [newOpen, setNewOpen] = useState(() => !REAL_STAFF_BOOKINGS && searchParams.get('new') === '1');
  const [ticketId] = useState(() => searchParams.get('ticket') || '');
  const [selectedId, setSelectedId] = useState(null);

  const servicesApi = useApi('/public/services');
  const landUnitsApi = useApi('/public/land-units');

  const query = useMemo(() => {
    const sp = new URLSearchParams();
    if (tab !== 'all') sp.set('status', tab);
    if (serviceFilter) sp.set('service_id', serviceFilter);
    const qs = sp.toString();
    return qs ? `/bookings?${qs}` : '/bookings';
  }, [tab, serviceFilter]);

  const bookingsApi = useApi(query, { ...REAL, every: REAL_STAFF_BOOKINGS ? 15000 : 0 });

  // New booking form state
  const [fPhone, setFPhone] = useState(() => cleanPhone(searchParams.get('phone') || ''));
  const [farmerState, setFarmerState] = useState({ loading: false, checked: false, farmer: null });
  const [newFarmerName, setNewFarmerName] = useState('');
  const [newFarmerVillage, setNewFarmerVillage] = useState('');
  const [addingFarmer, setAddingFarmer] = useState(false);

  const [selectedServiceId, setSelectedServiceId] = useState('');
  const [selectedFieldId, setSelectedFieldId] = useState('');
  const [addingField, setAddingField] = useState(false);
  const [fieldName, setFieldName] = useState('');
  const [fieldDistrict, setFieldDistrict] = useState('');
  const [fieldUnit, setFieldUnit] = useState('');
  const [fieldAmount, setFieldAmount] = useState('');
  const [crop, setCrop] = useState('');
  const [wantedOn, setWantedOn] = useState(todayISO());
  const [days, setDays] = useState('1');
  const [creatingBooking, setCreatingBooking] = useState(false);

  useEffect(() => {
    if (!REAL_STAFF_BOOKINGS && searchParams.get('new') === '1') {
      setNewOpen(true);
    }
  }, [searchParams]);

  useEffect(() => {
    const digits = cleanPhone(fPhone);
    if (digits.length !== 10) {
      setFarmerState({ loading: false, checked: false, farmer: null });
      return undefined;
    }
    let cancelled = false;
    setFarmerState({ loading: true, checked: false, farmer: null });
    api('GET', `/farmers?phone=${digits}`)
      .then((farmer) => {
        if (cancelled) return;
        setFarmerState({ loading: false, checked: true, farmer });
        setSelectedFieldId(farmer?.fields?.[0]?.id ? String(farmer.fields[0].id) : '');
        setAddingField(!farmer?.fields?.length);
      })
      .catch(() => {
        if (!cancelled) setFarmerState({ loading: false, checked: false, farmer: null });
      });
    return () => {
      cancelled = true;
    };
  }, [fPhone]);

  const services = servicesApi.data || [];
  const activeService = services.find((s) => String(s.id) === String(selectedServiceId)) || services[0] || null;
  const isToolService = activeService?.price_per === 'day';

  const districts = useMemo(() => {
    const list = landUnitsApi.data || [];
    return [...new Set(list.map((u) => u.district))].map((d) => ({ value: d, label: d }));
  }, [landUnitsApi.data]);

  const activeDistrict = fieldDistrict || districts[0]?.value || '';
  const unitOptions = useMemo(
    () =>
      (landUnitsApi.data || [])
        .filter((u) => u.district === activeDistrict)
        .map((u) => ({ value: u.unit, label: u.unit })),
    [landUnitsApi.data, activeDistrict]
  );
  const activeUnit = unitOptions.some((o) => o.value === fieldUnit) ? fieldUnit : unitOptions[0]?.value || '';

  const previewAcres = useMemo(() => {
    const match = (landUnitsApi.data || []).find(
      (u) => u.district === activeDistrict && u.unit === activeUnit
    );
    const amt = Number(fieldAmount);
    if (!match || !Number.isFinite(amt) || amt <= 0) return 0;
    return amt * match.acres_per_unit;
  }, [landUnitsApi.data, activeDistrict, activeUnit, fieldAmount]);

  const handleAddFarmer = async () => {
    if (!newFarmerName.trim() || !newFarmerVillage.trim()) {
      toast('Enter farmer name and village', 'bad');
      return;
    }
    setAddingFarmer(true);
    try {
      const created = await api('POST', '/farmers', {
        name: newFarmerName.trim(),
        phone: cleanPhone(fPhone),
        village: newFarmerVillage.trim(),
      });
      setFarmerState({ loading: false, checked: true, farmer: created });
      setAddingField(true);
      toast('Farmer added');
    } catch (err) {
      toast(err.message || 'Could not add farmer', 'bad');
    } finally {
      setAddingFarmer(false);
    }
  };

  const handleSaveField = async () => {
    const farmer = farmerState.farmer;
    if (!farmer) return;
    if (!fieldName.trim() || !Number(fieldAmount) || Number(fieldAmount) <= 0) {
      toast('Enter field name and valid land size', 'bad');
      return;
    }
    try {
      const field = await api('POST', `/farmers/${farmer.id}/fields`, {
        name: fieldName.trim(),
        district: activeDistrict,
        unit: activeUnit,
        amount: Number(fieldAmount),
      });
      const updatedFarmer = { ...farmer, fields: [...(farmer.fields || []), field] };
      setFarmerState({ loading: false, checked: true, farmer: updatedFarmer });
      setSelectedFieldId(String(field.id));
      setAddingField(false);
      setFieldName('');
      setFieldAmount('');
      toast('Field saved');
    } catch (err) {
      toast(err.message || 'Could not save field', 'bad');
    }
  };

  const closeNewPanel = () => {
    setNewOpen(false);
    if (searchParams.has('new') || searchParams.has('ticket')) {
      const next = new URLSearchParams(searchParams);
      next.delete('new');
      next.delete('ticket');
      next.delete('phone');
      setSearchParams(next, { replace: true });
    }
  };

  const handleCreateBooking = async (e) => {
    e.preventDefault();
    if (!farmerState.farmer) {
      toast('Find or add a farmer first', 'bad');
      return;
    }
    if (!activeService) {
      toast('Select a service', 'bad');
      return;
    }
    if (!isToolService && !selectedFieldId) {
      toast('Select or save a field first', 'bad');
      return;
    }

    setCreatingBooking(true);
    try {
      await api('POST', '/bookings', {
        farmer_id: farmerState.farmer.id,
        field_id: isToolService ? null : Number(selectedFieldId),
        service_id: activeService.id,
        wanted_on: wantedOn,
        crop: isToolService ? '' : crop.trim(),
        days: isToolService ? Number(days) : null,
        ticket_id: ticketId ? Number(ticketId) : null,
      });
      toast('Booking created and confirmed');
      closeNewPanel();
      setTab('confirmed');
      bookingsApi.reload();
    } catch (err) {
      toast(err.message || 'Could not create booking', 'bad');
    } finally {
      setCreatingBooking(false);
    }
  };

  // Detail panel state
  const detailApi = useApi(selectedId ? `/bookings/${selectedId}` : null, REAL);
  const selectedBooking = detailApi.data;
  const [actionLoading, setActionLoading] = useState(false);
  const [moveUpReason, setMoveUpReason] = useState('');
  const [showMoveUp, setShowMoveUp] = useState(false);

  // Dispute form state
  const [dAcres, setDAcres] = useState('');
  const [dEndMeter, setDEndMeter] = useState('');
  const [dStuckHours, setDStuckHours] = useState('');
  const [dNote, setDNote] = useState('');

  useEffect(() => {
    if (selectedBooking?.status === 'disputed' && selectedBooking.job) {
      setDAcres(String(selectedBooking.job.acres ?? ''));
      setDEndMeter(String(selectedBooking.job.end_meter ?? ''));
      setDStuckHours(String(selectedBooking.job.stuck_hours ?? '0'));
      setDNote('');
    }
  }, [selectedBooking]);

  const handleStatusChange = async (status) => {
    if (!selectedBooking) return;
    setActionLoading(true);
    try {
      await api('PATCH', `/bookings/${selectedBooking.id}`, { status }, REAL);
      toast(status === 'confirmed' ? 'Booking confirmed' : 'Booking cancelled');
    } catch (err) {
      toast(err.message || 'Could not update booking', 'bad');
    } finally {
      // Also after an error, because someone else may have changed this booking
      detailApi.reload();
      bookingsApi.reload();
      setActionLoading(false);
    }
  };

  const handleMoveUp = async (e) => {
    e.preventDefault();
    if (!selectedBooking) return;
    if (!moveUpReason.trim()) {
      toast('Write a reason to move to front', 'bad');
      return;
    }
    setActionLoading(true);
    try {
      await api('POST', `/bookings/${selectedBooking.id}/move-up`, { reason: moveUpReason.trim() });
      toast('Moved to front of queue');
      setMoveUpReason('');
      setShowMoveUp(false);
      detailApi.reload();
      bookingsApi.reload();
    } catch (err) {
      toast(err.message || 'Could not move booking', 'bad');
    } finally {
      setActionLoading(false);
    }
  };

  const handleResolveDispute = async (e) => {
    e.preventDefault();
    if (!selectedBooking) return;
    if (!dNote.trim()) {
      toast('Enter a resolution note', 'bad');
      return;
    }
    setActionLoading(true);
    try {
      await api('POST', `/jobs/${selectedBooking.id}/resolve`, {
        acres: Number(dAcres || 0),
        end_meter: Number(dEndMeter || 0),
        stuck_hours: Number(dStuckHours || 0),
        note: dNote.trim(),
      }, REAL);
      toast(REAL_STAFF_BOOKINGS ? 'Dispute settled' : 'Dispute settled and billed');
      detailApi.reload();
      bookingsApi.reload();
    } catch (err) {
      toast(err.message || 'Could not settle dispute', 'bad');
    } finally {
      setActionLoading(false);
    }
  };

  const columns = [
    ...(tab === 'confirmed'
      ? [{ key: 'queue', label: 'Queue', align: 'right', render: (r) => `#${r.queue_position ?? '—'}` }]
      : []),
    {
      key: 'booking_no',
      label: 'Booking',
      render: (r) => <span className="font-medium tabular-nums text-ink">{r.booking_no}</span>,
    },
    { key: 'farmer', label: 'Farmer', render: (r) => r.farmer?.name || '—' },
    { key: 'village', label: 'Village', render: (r) => r.village || r.farmer?.village || '—' },
    { key: 'service', label: 'Service', render: (r) => r.service?.name || '—' },
    {
      key: 'size',
      label: 'Size / Days',
      align: 'right',
      render: (r) => (r.field ? `${number(r.field.acres, 2)} ac` : r.days ? `${r.days} day${r.days > 1 ? 's' : ''}` : '—'),
    },
    {
      key: 'wanted_on',
      label: 'Wanted on',
      render: (r) => date(r.wanted_on),
    },
    {
      key: 'source',
      label: 'Source',
      render: (r) => (
        <span className={r.source === 'website' ? 'font-medium text-brand' : 'text-muted'}>
          {SOURCE_LABELS[r.source] || r.source}
        </span>
      ),
    },
    { key: 'status', label: 'Status', render: (r) => <Status value={r.status} /> },
  ];

  return (
    <Page
      title="Bookings"
      actions={
        REAL_STAFF_BOOKINGS ? null : (
          <Button kind="main" onClick={() => setNewOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            New booking
          </Button>
        )
      }
    >
      <div className="space-y-4">
        {REAL_STAFF_BOOKINGS && searchParams.get('new') === '1' ? (
          <p className="rounded-lg border border-line bg-card p-3 text-sm text-ink">
            Booking by phone is not ready here yet. For now, fill in the{' '}
            <Link to="/rent" className="font-medium text-brand hover:underline">
              rent form
            </Link>{' '}
            for the farmer, then confirm the request on this page.
          </p>
        ) : null}

        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <Tabs
            value={tab}
            onChange={setTab}
            items={[
              { value: 'requested', label: 'New requests' },
              { value: 'confirmed', label: 'Confirmed' },
              { value: 'scheduled', label: 'Scheduled' },
              { value: 'disputed', label: 'Disputed' },
              { value: 'all', label: 'All' },
            ]}
          />
          <div className="w-full sm:w-60">
            <select
              aria-label="Filter by service"
              value={serviceFilter}
              onChange={(e) => setServiceFilter(e.target.value)}
              className="block min-h-11 w-full rounded-lg border border-line bg-card px-3 text-sm text-ink md:min-h-10"
            >
              <option value="">All services</option>
              {services.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <Table
          columns={columns}
          rows={bookingsApi.data || []}
          loading={bookingsApi.loading}
          error={bookingsApi.error}
          onRetry={bookingsApi.reload}
          onRowClick={(row) => setSelectedId(row.id)}
          empty={
            <Empty
              title="No bookings in this tab"
              text="Create a new booking or check another status tab."
            />
          }
        />
      </div>

      {/* New Booking Panel */}
      <Panel open={newOpen} title="New booking" onClose={closeNewPanel}>
        <form onSubmit={handleCreateBooking} className="space-y-4">
          <Input
            label="Farmer phone (10 digits)"
            inputMode="numeric"
            placeholder="9826100011"
            value={fPhone}
            onChange={(e) => setFPhone(cleanPhone(e.target.value))}
          />

          {farmerState.loading ? <p className="text-sm text-muted">Looking up farmer...</p> : null}

          {farmerState.checked && !farmerState.farmer ? (
            <div className="space-y-3 rounded-lg border border-line bg-page p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-warn">
                New farmer — add details
              </p>
              <Input
                label="Farmer name"
                value={newFarmerName}
                onChange={(e) => setNewFarmerName(e.target.value)}
              />
              <Input
                label="Village"
                value={newFarmerVillage}
                onChange={(e) => setNewFarmerVillage(e.target.value)}
              />
              <Button onClick={handleAddFarmer} loading={addingFarmer}>
                Add farmer
              </Button>
            </div>
          ) : null}

          {farmerState.farmer ? (
            <div className="rounded-lg border border-brand bg-page p-3">
              <p className="text-sm font-semibold text-ink">{farmerState.farmer.name}</p>
              <p className="text-xs text-muted">
                {farmerState.farmer.village} · {phone(farmerState.farmer.phone)}
              </p>
            </div>
          ) : null}

          <Select
            label="Service"
            value={activeService ? String(activeService.id) : ''}
            onChange={(e) => setSelectedServiceId(e.target.value)}
            options={services.map((s) => ({
              value: String(s.id),
              label: `${s.name} (${money(s.price)}/${s.price_per})`,
            }))}
          />

          {isToolService ? (
            <Input
              label="Number of days"
              type="number"
              min="1"
              value={days}
              onChange={(e) => setDays(e.target.value)}
              hint="₹1,000 refundable deposit applies when giving the tool."
            />
          ) : farmerState.farmer ? (
            <div className="space-y-3 rounded-lg border border-line bg-page p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium text-ink">Field</p>
                {farmerState.farmer.fields?.length ? (
                  <button
                    type="button"
                    onClick={() => setAddingField((v) => !v)}
                    className="cursor-pointer text-xs font-medium text-brand hover:underline"
                  >
                    {addingField ? 'Use saved field' : '+ Add new field'}
                  </button>
                ) : null}
              </div>

              {!addingField && farmerState.farmer.fields?.length ? (
                <Select
                  label="Saved field"
                  value={selectedFieldId}
                  onChange={(e) => setSelectedFieldId(e.target.value)}
                  options={farmerState.farmer.fields.map((f) => ({
                    value: String(f.id),
                    label: `${f.name} — ${number(f.acres, 2)} acres (${f.district})`,
                  }))}
                />
              ) : (
                <div className="space-y-3">
                  <Input
                    label="Field name"
                    placeholder="e.g. North Plot"
                    value={fieldName}
                    onChange={(e) => setFieldName(e.target.value)}
                  />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Select
                      label="District"
                      value={activeDistrict}
                      onChange={(e) => {
                        setFieldDistrict(e.target.value);
                        setFieldUnit('');
                      }}
                      options={districts}
                    />
                    <Select
                      label="Unit"
                      value={activeUnit}
                      onChange={(e) => setFieldUnit(e.target.value)}
                      options={unitOptions}
                    />
                  </div>
                  <Input
                    label="Amount"
                    type="number"
                    min="0"
                    step="0.1"
                    value={fieldAmount}
                    onChange={(e) => setFieldAmount(e.target.value)}
                    hint={`Converts to ${number(previewAcres, 2)} acres`}
                  />
                  <Button onClick={handleSaveField}>Save field</Button>
                </div>
              )}
            </div>
          ) : null}

          {!isToolService ? (
            <Input
              label="Crop"
              placeholder="e.g. Wheat, Soybean"
              value={crop}
              onChange={(e) => setCrop(e.target.value)}
            />
          ) : null}

          <Input
            label="Wanted date"
            type="date"
            value={wantedOn}
            onChange={(e) => setWantedOn(e.target.value)}
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button onClick={closeNewPanel}>Cancel</Button>
            <Button kind="main" type="submit" loading={creatingBooking}>
              Create booking
            </Button>
          </div>
        </form>
      </Panel>

      {/* Booking Detail Panel */}
      <Panel
        open={Boolean(selectedId)}
        title={selectedBooking ? `Booking ${selectedBooking.booking_no}` : 'Booking'}
        onClose={() => {
          setSelectedId(null);
          setShowMoveUp(false);
          setMoveUpReason('');
        }}
      >
        {detailApi.loading ? <Loading /> : null}
        {detailApi.error ? <ErrorBox error={detailApi.error} onRetry={detailApi.reload} /> : null}

        {selectedBooking ? (
          <div className="space-y-6">
            <div className="space-y-2 rounded-lg border border-line bg-page p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-ink">{selectedBooking.farmer?.name}</h3>
                  <p className="text-sm text-muted">
                    {selectedBooking.farmer?.village} · {phone(selectedBooking.farmer?.phone)}
                  </p>
                </div>
                <Status value={selectedBooking.status} />
              </div>

              <dl className="grid grid-cols-2 gap-3 border-t border-line pt-3 text-sm">
                <div>
                  <dt className="text-xs text-muted">Service</dt>
                  <dd className="font-medium text-ink">{selectedBooking.service?.name}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Source</dt>
                  <dd className="text-ink">{SOURCE_LABELS[selectedBooking.source] || selectedBooking.source}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Wanted on</dt>
                  <dd className="text-ink">{date(selectedBooking.wanted_on)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Rate</dt>
                  <dd className="tabular-nums text-ink">
                    {money(selectedBooking.price)} / {selectedBooking.service?.price_per}
                  </dd>
                </div>
                {selectedBooking.status === 'confirmed' && selectedBooking.queue_position ? (
                  <div>
                    <dt className="text-xs text-muted">Queue number</dt>
                    <dd className="font-medium tabular-nums text-ink">#{selectedBooking.queue_position}</dd>
                  </div>
                ) : null}
                {selectedBooking.contact_name &&
                (selectedBooking.contact_name !== selectedBooking.farmer?.name ||
                  selectedBooking.village !== selectedBooking.farmer?.village) ? (
                  <div>
                    <dt className="text-xs text-muted">Name on this request</dt>
                    <dd className="text-ink">
                      {selectedBooking.contact_name}, {selectedBooking.village}
                    </dd>
                  </div>
                ) : null}
                {selectedBooking.field ? (
                  <div>
                    <dt className="text-xs text-muted">Field</dt>
                    <dd className="text-ink">
                      {selectedBooking.field.name} ({number(selectedBooking.field.acres, 2)} ac)
                    </dd>
                  </div>
                ) : null}
                {selectedBooking.days ? (
                  <div>
                    <dt className="text-xs text-muted">Days</dt>
                    <dd className="tabular-nums text-ink">{selectedBooking.days}</dd>
                  </div>
                ) : null}
                {selectedBooking.crop ? (
                  <div>
                    <dt className="text-xs text-muted">Crop</dt>
                    <dd className="text-ink">{selectedBooking.crop}</dd>
                  </div>
                ) : null}
                {selectedBooking.note ? (
                  <div className="col-span-2">
                    <dt className="text-xs text-muted">Farmer's note</dt>
                    <dd className="whitespace-pre-line break-words text-ink">{selectedBooking.note}</dd>
                  </div>
                ) : null}
                {selectedBooking.starts_at ? (
                  <div className="col-span-2">
                    <dt className="text-xs text-muted">Scheduled</dt>
                    <dd className="text-ink">
                      {dateTime(selectedBooking.starts_at)} — {dateTime(selectedBooking.ends_at)}
                    </dd>
                  </div>
                ) : null}
                {selectedBooking.resources?.length ? (
                  <div className="col-span-2">
                    <dt className="text-xs text-muted">Machines and operator</dt>
                    <dd className="text-ink">{selectedBooking.resources.map((r) => r.name).join(', ')}</dd>
                  </div>
                ) : null}
              </dl>
            </div>

            {selectedBooking.job && selectedBooking.status !== 'disputed' ? (
              <div className="space-y-3 rounded-lg border border-line bg-card p-4">
                <h4 className="text-sm font-semibold text-ink">Work done</h4>
                <dl className="grid grid-cols-2 gap-3 text-sm tabular-nums">
                  <div>
                    <dt className="text-xs text-muted">Meter</dt>
                    <dd className="text-ink">
                      {selectedBooking.job.start_meter} → {selectedBooking.job.end_meter ?? 'running'}
                    </dd>
                  </div>
                  {selectedBooking.status !== 'in_progress' ? (
                    <>
                      <div>
                        <dt className="text-xs text-muted">Acres</dt>
                        <dd className="text-ink">{number(selectedBooking.job.acres, 2)}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted">Stuck</dt>
                        <dd className="text-ink">
                          {selectedBooking.job.stuck_hours || 0} hr
                          {selectedBooking.job.stuck_reason ? ` (${selectedBooking.job.stuck_reason})` : ''}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted">Amount</dt>
                        <dd className="font-semibold text-ink">{money(selectedBooking.job.amount)}</dd>
                      </div>
                    </>
                  ) : null}
                  {selectedBooking.status === 'finished' && REAL_STAFF_BOOKINGS ? (
                    <div className="col-span-2">
                      <dt className="text-xs text-muted">Farmer</dt>
                      <dd className="text-ink">
                        {selectedBooking.job.farmer_confirmed ? 'Agreed with the work' : 'Not checked yet'}
                      </dd>
                    </div>
                  ) : null}
                </dl>
                {REAL_STAFF_BOOKINGS && selectedBooking.job.photo_url ? (
                  <img
                    src={selectedBooking.job.photo_url}
                    alt="Photo from the operator"
                    className="w-full rounded-lg border border-line"
                  />
                ) : null}
              </div>
            ) : null}

            {/* Actions */}
            <div className="flex flex-wrap gap-2">
              {selectedBooking.status === 'requested' ? (
                <Button kind="main" loading={actionLoading} onClick={() => handleStatusChange('confirmed')}>
                  Confirm
                </Button>
              ) : null}

              {selectedBooking.status === 'confirmed' ? (
                selectedBooking.service?.price_per === 'day' ? (
                  REAL_STAFF_BOOKINGS ? null : (
                    <Button
                      kind="main"
                      onClick={() => navigate(`/app/tools?booking=${selectedBooking.id}`)}
                    >
                      Give tool
                    </Button>
                  )
                ) : (
                  <Button
                    kind="main"
                    onClick={() => navigate(`/app/schedule?booking=${selectedBooking.id}`)}
                  >
                    Schedule
                  </Button>
                )
              ) : null}

              {selectedBooking.status === 'confirmed' && selectedBooking.queue_position > 1 && !REAL_STAFF_BOOKINGS ? (
                <Button onClick={() => setShowMoveUp((v) => !v)}>
                  <ArrowUp className="h-4 w-4" aria-hidden="true" />
                  Move to front
                </Button>
              ) : null}

              {['requested', 'confirmed', 'scheduled'].includes(selectedBooking.status) ? (
                <Button kind="danger" loading={actionLoading} onClick={() => handleStatusChange('cancelled')}>
                  Cancel
                </Button>
              ) : null}
            </div>

            {showMoveUp ? (
              <form onSubmit={handleMoveUp} className="space-y-3 rounded-lg border border-line bg-page p-4">
                <TextArea
                  label="Reason for moving to front"
                  placeholder="e.g. Emergency harvest before rain"
                  value={moveUpReason}
                  onChange={(e) => setMoveUpReason(e.target.value)}
                />
                <div className="flex justify-end gap-2">
                  <Button onClick={() => setShowMoveUp(false)}>Close</Button>
                  <Button kind="main" type="submit" loading={actionLoading}>
                    Save move
                  </Button>
                </div>
              </form>
            ) : null}

            {/* Dispute resolution */}
            {selectedBooking.status === 'disputed' && selectedBooking.job ? (
              <div className="space-y-4 rounded-lg border border-bad bg-card p-4">
                <h4 className="text-sm font-semibold text-bad">Disputed job — settle</h4>
                <div className="space-y-1 text-sm text-ink">
                  <p>
                    <span className="text-muted">Complaint:</span> {selectedBooking.job.dispute_note}
                  </p>
                  <p className="tabular-nums">
                    <span className="text-muted">Operator recorded:</span> {selectedBooking.job.acres} acres, meter{' '}
                    {selectedBooking.job.start_meter} → {selectedBooking.job.end_meter}, stuck{' '}
                    {selectedBooking.job.stuck_hours || 0} hr
                  </p>
                </div>
                {selectedBooking.job.photo_url ? (
                  <img
                    src={selectedBooking.job.photo_url}
                    alt="Operator meter reading"
                    className="w-full rounded-lg border border-line object-cover"
                  />
                ) : null}

                <form onSubmit={handleResolveDispute} className="space-y-3 border-t border-line pt-3">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Input
                      label="Final acres"
                      type="number"
                      step="0.1"
                      value={dAcres}
                      onChange={(e) => setDAcres(e.target.value)}
                    />
                    <Input
                      label="End meter"
                      type="number"
                      step="0.1"
                      value={dEndMeter}
                      onChange={(e) => setDEndMeter(e.target.value)}
                    />
                    <Input
                      label="Stuck hrs"
                      type="number"
                      step="0.1"
                      value={dStuckHours}
                      onChange={(e) => setDStuckHours(e.target.value)}
                    />
                  </div>
                  <TextArea
                    label="Settlement note"
                    placeholder="Agreed measurement with farmer..."
                    value={dNote}
                    onChange={(e) => setDNote(e.target.value)}
                  />
                  <Button kind="main" type="submit" loading={actionLoading} className="w-full">
                    {REAL_STAFF_BOOKINGS ? 'Settle' : 'Settle & bill'}
                  </Button>
                </form>
              </div>
            ) : null}
          </div>
        ) : null}
      </Panel>
    </Page>
  );
}
