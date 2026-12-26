import { LINE_MAX, PLACE_MAX, isPincode, typedDigits } from '../lib/limits.js';
import { Input } from './Fields.jsx';

export const EMPTY_ADDRESS = { village: '', tehsil: '', district: '', pincode: '', address_line: '' };

// What staff type is sent like this. Only the village is needed on the phone.
export const cleanAddress = (form) =>
  Object.fromEntries(Object.keys(EMPTY_ADDRESS).map((key) => [key, String(form[key] ?? '').trim()]));

export function addressError(form) {
  const { village, pincode } = cleanAddress(form);
  if (village.length < 2) return 'Enter the village';
  if (pincode && !isPincode(pincode)) return 'The PIN code must have 6 digits';
  return null;
}

export function AddressFields({ value, onChange }) {
  const bind = (key, clean = (v) => v) => ({
    value: value[key] ?? '',
    onChange: (e) => onChange({ ...value, [key]: clean(e.target.value) }),
  });
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <Input label="Village" maxLength={PLACE_MAX} {...bind('village')} />
        <Input label="Tehsil" maxLength={PLACE_MAX} {...bind('tehsil')} />
        <Input label="District" maxLength={PLACE_MAX} {...bind('district')} />
        <Input label="PIN code (6 digits)" inputMode="numeric" {...bind('pincode', (v) => typedDigits(v, 6))} />
      </div>
      <Input label="House, street or landmark" maxLength={LINE_MAX} {...bind('address_line')} />
    </div>
  );
}
