import { useState } from 'react';
import { Button, Card, ErrorBox, Input, Loading, useToast } from '../../components/index.js';
import { api, REAL_STAFF_BOOKINGS } from '../../lib/api.js';
import { tr } from '../../lib/lang.js';
import { typedDigits } from '../../lib/limits.js';

const REAL = { real: REAL_STAFF_BOOKINGS };

// One PIN for everyone who is new
export function StartPin({ pinApi }) {
  const toast = useToast();
  const [pin, setPin] = useState('');
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const isSet = pinApi.data?.is_set;

  const save = async (e) => {
    e.preventDefault();
    if (!/^\d{4,6}$/.test(pin)) return setError('Enter a PIN of 4 to 6 digits.');
    setSaving(true);
    setError(null);
    try {
      await api('PUT', '/start-pin', { pin }, REAL);
      toast('Starting PIN saved');
      setPin('');
      pinApi.reload();
    } catch (err) {
      setError(err?.message || 'Could not save the PIN');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card title="One starting PIN for everyone (optional)">
      {pinApi.loading && !pinApi.data ? <Loading /> : null}
      {pinApi.error ? <ErrorBox error={pinApi.error} onRetry={pinApi.reload} /> : null}
      {pinApi.data ? (
        <form onSubmit={save} className="space-y-3">
          <p className="text-sm text-ink">
            {tr('Set it if you do not want to type a PIN for each person. The app then asks them to choose their own PIN.')}
          </p>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
            <div className="sm:w-64">
              <Input
                label={isSet ? 'New starting PIN' : 'Starting PIN'}
                inputMode="numeric"
                autoComplete="off"
                value={pin}
                onChange={(e) => setPin(typedDigits(e.target.value, 6))}
                error={error}
                hint="4 to 6 digits, not 1234 or 1111."
              />
            </div>
            <Button kind="main" type="submit" loading={saving} className="sm:mt-6.5">
              {isSet ? tr('Change') : tr('Save')}
            </Button>
          </div>
          <p className={`text-sm font-medium ${isSet ? 'text-good' : 'text-warn'}`}>
            {isSet ? tr('A starting PIN is set. It is not shown here, so remember it.') : tr('Not set. Type a PIN for each person you add.')}
          </p>
        </form>
      ) : null}
    </Card>
  );
}
