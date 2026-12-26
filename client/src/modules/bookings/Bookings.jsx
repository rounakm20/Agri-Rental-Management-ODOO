import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { ArrowUp, Plus, ReceiptIndianRupee } from 'lucide-react';
import {
  AddressFields,
  Button,
  EMPTY_ADDRESS,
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
  addressError,
  cleanAddress,
  useToast,
} from '../../components/index.js';
import { api, REAL_STAFF_BOOKINGS } from '../../lib/api.js';
import { cleanPhone, date, dateTime, fullAddress, money, number, phone, todayISO } from '../../lib/format.js';
import { DAYS_MAX, HOURS_MAX, isName, isWhole, NAME_MAX, typedDigits, typedName, typedPhone } from '../../lib/limits.js';
import { tr, useAppLang } from '../../lib/lang.js';
import { useApi } from '../../lib/useApi.js';

const SOURCE_LABELS = {
  website: 'Website',
  call: 'Call',
  missed_call: 'Missed call',
  whatsapp: 'WhatsApp',
};

const REAL = { real: REAL_STAFF_BOOKINGS };

// '3.1 ac', '2 days' or '3 hours'
function sizeText(b) {
  const count = (n, unit) => n && tr(`{n} ${unit}${n > 1 ? 's' : ''}`, { n });
  return [b.field && tr('{n} ac', { n: number(b.field.acres, 2) }), count(b.days, 'day'), count(b.hours, 'hour')].filter(Boolean).join(', ') || '—';
}

// Money from earlier work that is still open
function DueNote({ amount }) {
  if (!(amount > 0)) return null;
  return (
    <p className="mt-2 inline-block rounded border border-warn bg-card px-2 py-1 text-sm font-semibold tabular-nums text-warn">
     {tr('Still has to pay {amount}', { amount: money(amount) })}
    </p>
  );
}

export function Bookings() {
  useAppLang();
  const toast = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [tab, setTab] = useState('requested');
  const [serviceFilter, setServiceFilter] = useState('');
  const [newOpen, setNewOpen] = useState(() => searchParams.get('new') === '1');
  const ticketId = searchParams.get('ticket') || '';
  const [selectedId, setSelectedId] = useState(null);

  const servicesApi = useApi('/public/services');
  const landUnitsApi = useApi('/public/land-units');
  const toolModels = useApi('/public/tools').data || [];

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
  const [address, setAddress] = useState(EMPTY_ADDRESS); // of a new farmer, or being corrected
  const [editAddress, setEditAddress] = useState(false);
  const [addingFarmer, setAddingFarmer] = useState(false);

  const [selectedServiceId, setSelectedServiceId] = useState('');
  const [selectedFieldId, setSelectedFieldId] = useState('');
  const [addingField, setAddingField] = useState(false);
  const [fieldName, setFieldName] = useState('');
  const [fieldDistrict, setFieldDistrict] = useState('');
  const [fieldUnit, setFieldUnit] = useState('');
  const [fieldAmount, setFieldAmount] = useState('');
  const [crop, setCrop] = useState('');
  const [hours, setHours] = useState('');
  const [wantedOn, setWantedOn] = useState(todayISO());
  const [days, setDays] = useState('1');
  const [timeUnit, setTimeUnit] = useState('days');
  const [toolName, setToolName] = useState('');
  const [creatingBooking, setCreatingBooking] = useState(false);

  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setNewOpen(true);
    }
  }, [searchParams]);

  useEffect(() => {
    const digits = cleanPhone(fPhone);
    setEditAddress(false);
    if (digits.length !== 10) {
      setFarmerState({ loading: false, checked: false, farmer: null });
      return undefined;
    }
    let cancelled = false;
    setFarmerState({ loading: true, checked: false, farmer: null });
    api('GET', `/farmers?phone=${digits}`, undefined, REAL)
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
    const problem = isName(newFarmerName.trim()) ? addressError(address) : tr('Enter a name of 2 to {n} letters, without numbers', { n: NAME_MAX });
    if (problem) {
      toast(problem, 'bad');
      return;
    }
    setAddingFarmer(true);
    try {
      const created = await api('POST', '/farmers', {
        name: newFarmerName.trim(),
        phone: cleanPhone(fPhone),
        ...cleanAddress(address),
      }, REAL);
      setFarmerState({ loading: false, checked: true, farmer: created });
      setAddingField(true);
      toast('Farmer added');
    } catch (err) {
      toast(err.message || 'Could not add farmer', 'bad');
    } finally {
      setAddingFarmer(false);
    }
  };

  const handleSaveAddress = async () => {
    const problem = addressError(address);
    if (problem) {
      toast(problem, 'bad');
      return;
    }
    setAddingFarmer(true);
    try {
      const farmer = await api('PATCH', `/farmers/${farmerState.farmer.id}`, cleanAddress(address), REAL);
      setFarmerState((prev) => ({ ...prev, farmer }));
      setEditAddress(false);
      toast('Address saved');
    } catch (err) {
      toast(err.message || 'Could not save the address', 'bad');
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
      }, REAL);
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

  // With another, the panel stays open for the next thing the farmer wants
  const createBooking = async (another) => {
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

    const byHour = isToolService && timeUnit === 'hours';
    const askHours = byHour || activeService.price_per === 'hour';
    if (isToolService && !isWhole(days, byHour ? HOURS_MAX : DAYS_MAX)) {
      toast(tr(byHour ? 'Enter 1 to {n} hours' : 'Enter 1 to {n} days', { n: byHour ? HOURS_MAX : DAYS_MAX }), 'bad');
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
        days: isToolService && !byHour ? Number(days) : null,
        hours: byHour ? Number(days) : askHours && isWhole(hours, HOURS_MAX) ? Number(hours) : null,
        tool_name: isToolService ? toolName || toolModels[0]?.name || null : null,
        ticket_id: ticketId ? Number(ticketId) : null,
      }, REAL);
      toast(another ? 'Booking created. Add the next one.' : 'Booking created and confirmed');
      if (!another) closeNewPanel();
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
      await api('POST', `/bookings/${selectedBooking.id}/move-up`, { reason: moveUpReason.trim() }, REAL);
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
      toast('Dispute settled and billed');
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
    {
      key: 'farmer',
      label: 'Farmer',
      render: (r) => (
        <div>
          {r.farmer?.name || '—'}
          {r.farmer?.pending_amount > 0 ? (
            <p className="text-xs font-semibold tabular-nums text-warn">{tr('Due {amount}', { amount: money(r.farmer.pending_amount) })}</p>
          ) : null}
        </div>
      ),
    },
    { key: 'village', label: 'Village', render: (r) => r.village || r.farmer?.village || '—' },
    { key: 'service', label: 'Service', render: (r) => r.tool_name || tr(r.service?.name) || '—' },
    {
      key: 'size',
      label: 'Size / Time',
      align: 'right',
      render: sizeText,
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
          {tr(SOURCE_LABELS[r.source] || r.source)}
        </span>
      ),
    },
    { key: 'status', label: 'Status', render: (r) => <Status value={r.status} /> },
  ];

  return (
    <Page
      title="Bookings"
      actions={
        <Button kind="main" onClick={() => setNewOpen(true)}>
          <Plus className="h-4 w-4" aria-hidden="true" />
         {tr('New booking')}
        </Button>
      }
    >
      <div className="space-y-4">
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
              aria-label={tr('Filter by service')}
              value={serviceFilter}
              onChange={(e) => setServiceFilter(e.target.value)}
              className="block min-h-11 w-full rounded-lg border border-line bg-card px-3 text-sm text-ink md:min-h-10"
            >
              <option value="">{tr('All services')}</option>
              {services.map((s) => (
                <option key={s.id} value={s.id}>
                  {tr(s.name)}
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
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createBooking(false);
          }}
          className="space-y-4"
        >
          <Input
            label="Farmer phone (10 digits)"
            inputMode="numeric"
            placeholder="9826100011"
            value={fPhone}
            onChange={(e) => setFPhone(typedPhone(e.target.value))}
          />

          {farmerState.loading ? <p className="text-sm text-muted">{tr('Looking up farmer...')}</p> : null}

          {farmerState.checked && !farmerState.farmer ? (
            <div className="space-y-3 rounded-lg border border-line bg-page p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-warn">
               {tr('New farmer — add details')}
              </p>
              <Input
                label="Farmer name"
                value={newFarmerName}
                maxLength={NAME_MAX}
                onChange={(e) => setNewFarmerName(typedName(e.target.value))}
              />
              <AddressFields value={address} onChange={setAddress} />
              <Button onClick={handleAddFarmer} loading={addingFarmer}>
               {tr('Add farmer')}
              </Button>
            </div>
          ) : null}

          {farmerState.farmer ? (
            <div className="rounded-lg border border-brand bg-page p-3">
              <p className="text-sm font-semibold text-ink">{farmerState.farmer.name}</p>
              <p className="text-sm tabular-nums text-muted">{phone(farmerState.farmer.phone)}</p>
              <p className="text-sm text-muted">{fullAddress(farmerState.farmer.address, farmerState.farmer.village)}</p>
              <DueNote amount={farmerState.farmer.pending_amount} />
              {editAddress ? (
                <div className="mt-3 space-y-3 border-t border-line pt-3">
                  <AddressFields value={address} onChange={setAddress} />
                  <div className="flex justify-end gap-2">
                    <Button onClick={() => setEditAddress(false)}>{tr('Close')}</Button>
                    <Button kind="main" loading={addingFarmer} onClick={handleSaveAddress}>{tr('Save address')}</Button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setAddress({ ...EMPTY_ADDRESS, ...farmerState.farmer.address, village: farmerState.farmer.village });
                    setEditAddress(true);
                  }}
                  className="mt-2 block cursor-pointer text-sm font-medium text-brand hover:underline"
                >
                  {farmerState.farmer.address?.pincode ? tr('Edit address') : tr('Complete the address')}
                </button>
              )}
            </div>
          ) : null}

          <Select
            label="Service"
            value={activeService ? String(activeService.id) : ''}
            onChange={(e) => setSelectedServiceId(e.target.value)}
            options={services.map((s) => ({
              value: String(s.id),
              label: `${tr(s.name)} (${money(s.price)} / ${tr(s.price_per)})`,
            }))}
          />

          {isToolService ? (
            <>
              {toolModels.length > 0 ? (
                <Select
                  label="Tool"
                  value={toolName || toolModels[0].name}
                  onChange={(e) => setToolName(e.target.value)}
                  options={toolModels.map((m) => ({ value: m.name, label: `${m.name} (${tr(m.kind)})` }))}
                />
              ) : null}
              <div className="grid grid-cols-2 gap-3">
                <Input
                  label={timeUnit === 'hours' ? 'Number of hours' : 'Number of days'}
                  inputMode="numeric"
                  value={days}
                  onChange={(e) => setDays(typedDigits(e.target.value, timeUnit === 'hours' ? 2 : 3))}
                />
                <Select
                  label="For"
                  value={timeUnit}
                  onChange={(e) => setTimeUnit(e.target.value)}
                  options={[
                    { value: 'days', label: 'Days' },
                    ...(activeService.hour_price ? [{ value: 'hours', label: tr('Hours ({price} each)', { price: money(activeService.hour_price) }) }] : []),
                  ]}
                />
              </div>
              <p className="text-xs text-muted">{tr('₹1,000 refundable deposit applies when giving the tool.')}</p>
            </>
          ) : farmerState.farmer ? (
            <div className="space-y-3 rounded-lg border border-line bg-page p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium text-ink">{tr('Field')}</p>
                {farmerState.farmer.fields?.length ? (
                  <button
                    type="button"
                    onClick={() => setAddingField((v) => !v)}
                    className="cursor-pointer text-xs font-medium text-brand hover:underline"
                  >
                    {addingField ? tr('Use saved field') : tr('+ Add new field')}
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
                    label: `${f.name}, ${tr('{n} acres', { n: number(f.acres, 2) })} (${f.district})`,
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
                    hint={tr('Converts to {n} acres', { n: number(previewAcres, 2) })}
                  />
                  <Button onClick={handleSaveField}>{tr('Save field')}</Button>
                </div>
              )}
            </div>
          ) : null}

          {activeService?.price_per === 'hour' ? (
            <Input
              label="About how many hours? (optional)"
              inputMode="numeric"
              value={hours}
              onChange={(e) => setHours(typedDigits(e.target.value, 2))}
            />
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
            min={todayISO()}
            value={wantedOn}
            onChange={(e) => setWantedOn(e.target.value)}
          />

          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <Button onClick={closeNewPanel}>{tr('Cancel')}</Button>
            <Button loading={creatingBooking} onClick={() => createBooking(true)}>
             {tr('Save and add another')}
            </Button>
            <Button kind="main" type="submit" loading={creatingBooking}>
             {tr('Create booking')}
            </Button>
          </div>
        </form>
      </Panel>

      {/* Booking Detail Panel */}
      <Panel
        open={Boolean(selectedId)}
        title={selectedBooking ? tr('Booking {no}', { no: selectedBooking.booking_no }) : 'Booking'}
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
                  <p className="text-sm tabular-nums text-muted">{phone(selectedBooking.farmer?.phone)}</p>
                  <DueNote amount={selectedBooking.farmer?.pending_amount} />
                </div>
                <Status value={selectedBooking.status} />
              </div>

              <dl className="grid grid-cols-2 gap-3 border-t border-line pt-3 text-sm">
                <div>
                  <dt className="text-xs text-muted">{tr('Service')}</dt>
                  <dd className="font-medium text-ink">{selectedBooking.tool_name || tr(selectedBooking.service?.name)}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-xs text-muted">{tr('Address')}</dt>
                  <dd className="break-words text-ink">
                    {fullAddress(selectedBooking.address, selectedBooking.village || selectedBooking.farmer?.village)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">{tr('Source')}</dt>
                  <dd className="text-ink">{tr(SOURCE_LABELS[selectedBooking.source] || selectedBooking.source)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">{tr('Wanted on')}</dt>
                  <dd className="text-ink">{date(selectedBooking.wanted_on)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">{tr('Rate')}</dt>
                  <dd className="tabular-nums text-ink">
                    {selectedBooking.hour_price
                      ? `${money(selectedBooking.hour_price)} / ${tr('hour')}`
                      : `${money(selectedBooking.price)} / ${tr(selectedBooking.service?.price_per)}`}
                  </dd>
                </div>
                {selectedBooking.status === 'confirmed' && selectedBooking.queue_position ? (
                  <div>
                    <dt className="text-xs text-muted">{tr('Queue number')}</dt>
                    <dd className="font-medium tabular-nums text-ink">#{selectedBooking.queue_position}</dd>
                  </div>
                ) : null}
                {selectedBooking.contact_name &&
                (selectedBooking.contact_name !== selectedBooking.farmer?.name ||
                  selectedBooking.village !== selectedBooking.farmer?.village) ? (
                  <div>
                    <dt className="text-xs text-muted">{tr('Name on this request')}</dt>
                    <dd className="text-ink">
                      {selectedBooking.contact_name}, {selectedBooking.village}
                    </dd>
                  </div>
                ) : null}
                {selectedBooking.field ? (
                  <div>
                    <dt className="text-xs text-muted">{tr('Field')}</dt>
                    <dd className="text-ink">
                      {selectedBooking.field.name} ({tr('{n} ac', { n: number(selectedBooking.field.acres, 2) })})
                    </dd>
                  </div>
                ) : null}
                {selectedBooking.days ? (
                  <div>
                    <dt className="text-xs text-muted">{tr('Days')}</dt>
                    <dd className="tabular-nums text-ink">{selectedBooking.days}</dd>
                  </div>
                ) : null}
                {selectedBooking.hours ? (
                  <div>
                    <dt className="text-xs text-muted">{tr('Hours asked for')}</dt>
                    <dd className="tabular-nums text-ink">{selectedBooking.hours}</dd>
                  </div>
                ) : null}
                {selectedBooking.crop ? (
                  <div>
                    <dt className="text-xs text-muted">{tr('Crop')}</dt>
                    <dd className="text-ink">{selectedBooking.crop}</dd>
                  </div>
                ) : null}
                {selectedBooking.note ? (
                  <div className="col-span-2">
                    <dt className="text-xs text-muted">{tr("Farmer's note")}</dt>
                    <dd className="whitespace-pre-line break-words text-ink">{selectedBooking.note}</dd>
                  </div>
                ) : null}
                {selectedBooking.starts_at ? (
                  <div className="col-span-2">
                    <dt className="text-xs text-muted">{tr('Scheduled')}</dt>
                    <dd className="text-ink">
                      {dateTime(selectedBooking.starts_at)} — {dateTime(selectedBooking.ends_at)}
                    </dd>
                  </div>
                ) : null}
                {selectedBooking.resources?.length ? (
                  <div className="col-span-2">
                    <dt className="text-xs text-muted">{tr('Machines and operator')}</dt>
                    <dd className="text-ink">{selectedBooking.resources.map((r) => r.name).join(', ')}</dd>
                  </div>
                ) : null}
              </dl>
            </div>

            {selectedBooking.job && selectedBooking.status !== 'disputed' ? (
              <div className="space-y-3 rounded-lg border border-line bg-card p-4">
                <h4 className="text-sm font-semibold text-ink">{tr('Work done')}</h4>
                <dl className="grid grid-cols-2 gap-3 text-sm tabular-nums">
                  <div>
                    <dt className="text-xs text-muted">{tr('Meter')}</dt>
                    <dd className="text-ink">
                      {selectedBooking.job.start_meter} → {selectedBooking.job.end_meter ?? tr('running')}
                    </dd>
                  </div>
                  {selectedBooking.status !== 'in_progress' ? (
                    <>
                      <div>
                        <dt className="text-xs text-muted">{tr('Acres')}</dt>
                        <dd className="text-ink">{number(selectedBooking.job.acres, 2)}</dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted">{tr('Stuck')}</dt>
                        <dd className="text-ink">
                          {selectedBooking.job.stuck_hours || 0}{' '}{tr('hr')}
                          {selectedBooking.job.stuck_reason ? ` (${selectedBooking.job.stuck_reason})` : ''}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-muted">{tr('Amount')}</dt>
                        <dd className="font-semibold text-ink">{money(selectedBooking.job.amount)}</dd>
                      </div>
                    </>
                  ) : null}
                  {selectedBooking.status === 'finished' && REAL_STAFF_BOOKINGS ? (
                    <div className="col-span-2">
                      <dt className="text-xs text-muted">{tr('Farmer')}</dt>
                      <dd className="text-ink">{tr('Has not checked the work yet')}</dd>
                    </div>
                  ) : null}
                </dl>
                {REAL_STAFF_BOOKINGS && selectedBooking.job.photo_url ? (
                  <img
                    src={selectedBooking.job.photo_url}
                    alt={tr('Photo from the operator')}
                    className="w-full rounded-lg border border-line"
                  />
                ) : null}
              </div>
            ) : null}

            {selectedBooking.same_request?.length ? (
              <div className="rounded-lg border border-line bg-card p-4">
                <h4 className="text-sm font-semibold text-ink">{tr('Also in this request')}</h4>
                <ul className="mt-2 space-y-1">
                  {selectedBooking.same_request.map((other) => (
                    <li key={other.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedId(other.id)}
                        className="flex min-h-10 w-full cursor-pointer items-center justify-between gap-3 text-left text-sm hover:underline"
                      >
                        <span className="text-brand">{other.booking_no} · {tr(other.name)}</span>
                        <Status value={other.status} />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {/* Actions */}
            <div className="flex flex-wrap gap-2">
              {selectedBooking.status === 'requested' ? (
                <Button kind="main" loading={actionLoading} onClick={() => handleStatusChange('confirmed')}>
                 {tr('Confirm')}
                </Button>
              ) : null}

              {selectedBooking.status === 'confirmed' ? (
                selectedBooking.service?.price_per === 'day' ? (
                  <Button kind="main" onClick={() => navigate(`/app/tools?booking=${selectedBooking.id}`)}>
                   {tr('Give tool')}
                  </Button>
                ) : (
                  <Button
                    kind="main"
                    onClick={() => navigate(`/app/schedule?booking=${selectedBooking.id}`)}
                  >
                   {tr('Schedule')}
                  </Button>
                )
              ) : null}

              {selectedBooking.track_token ? (
                <a
                  href={`/booking-bill/${selectedBooking.track_token}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border border-line bg-card px-4 py-2 text-base font-medium text-ink transition-colors duration-150 hover:bg-page md:min-h-10 md:text-sm"
                >
                  <ReceiptIndianRupee className="h-4 w-4" aria-hidden="true" />
                 {tr('Booking bill')}
                </a>
              ) : null}

              {selectedBooking.status === 'confirmed' && selectedBooking.queue_position > 1 ? (
                <Button onClick={() => setShowMoveUp((v) => !v)}>
                  <ArrowUp className="h-4 w-4" aria-hidden="true" />
                 {tr('Move to front')}
                </Button>
              ) : null}

              {['requested', 'confirmed', 'scheduled'].includes(selectedBooking.status) ? (
                <Button kind="danger" loading={actionLoading} onClick={() => handleStatusChange('cancelled')}>
                 {tr('Cancel')}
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
                  <Button onClick={() => setShowMoveUp(false)}>{tr('Close')}</Button>
                  <Button kind="main" type="submit" loading={actionLoading}>
                   {tr('Save move')}
                  </Button>
                </div>
              </form>
            ) : null}

            {/* Dispute resolution */}
            {selectedBooking.status === 'disputed' && selectedBooking.job ? (
              <div className="space-y-4 rounded-lg border border-bad bg-card p-4">
                <h4 className="text-sm font-semibold text-bad">{tr('Disputed job — settle')}</h4>
                <div className="space-y-1 text-sm text-ink">
                  <p>
                    <span className="text-muted">{tr('Complaint:')}</span> {selectedBooking.job.dispute_note}
                  </p>
                  <p className="tabular-nums">
                    <span className="text-muted">{tr('Operator recorded:')}</span> {tr('{acres} acres, meter {start} → {end}, stuck {stuck} hr', {
                      acres: selectedBooking.job.acres, start: selectedBooking.job.start_meter,
                      end: selectedBooking.job.end_meter, stuck: selectedBooking.job.stuck_hours || 0,
                    })}
                  </p>
                </div>
                {selectedBooking.job.photo_url ? (
                  <img
                    src={selectedBooking.job.photo_url}
                    alt={tr('Operator meter reading')}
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
                   {tr('Settle & bill')}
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
