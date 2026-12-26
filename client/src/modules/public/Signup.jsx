import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { Button, ErrorBox, Input } from '../../components/index.js';
import { homeForRole, useAuth } from '../../lib/auth.jsx';
import { NAME_MAX, PLACE_MAX, isName, isPhone, isPlace, typedName, typedPhone } from '../../lib/limits.js';
import { cleanPhone } from '../../lib/format.js';
import { AccountPage, PinInput } from './AccountPage.jsx';
import { useLang } from './useLang.js';

export function Signup() {
  const { lang, t, toggleLang } = useLang();
  const { user, loading: checking, signup } = useAuth();
  // Filled when the farmer comes from a booking: add is its track token
  const { add, name = '', phone = '', village = '' } = useLocation().state || {};

  const [form, setForm] = useState({ name, phone, village, pin: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  if (!checking && user) return <Navigate to={homeForRole(user.role)} state={{ add }} replace />;

  const field = (key, clean = (v) => v) => ({
    value: form[key],
    error: errors[key],
    onChange: (e) => {
      const value = clean(e.target.value);
      setForm((prev) => ({ ...prev, [key]: value }));
      setErrors((prev) => ({ ...prev, [key]: undefined }));
    },
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    const input = {
      name: form.name.trim(),
      phone: cleanPhone(form.phone),
      village: form.village.trim(),
      pin: form.pin.trim(),
    };
    const nextErrors = {};
    if (!isName(input.name)) nextErrors.name = t.errName;
    if (!isPhone(input.phone)) nextErrors.phone = t.errPhone;
    if (!isPlace(input.village)) nextErrors.village = t.errVillage;
    if (!/^\d{4,6}$/.test(input.pin)) nextErrors.pin = t.errNewPin;
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    setError(null);
    try {
      await signup(input); // the page then moves on by itself, see Navigate above
    } catch (err) {
      const known = { 409: t.errPhoneTaken, 429: t.errTooMany };
      setError(known[err?.status] || err?.message);
      setSaving(false);
    }
  };

  return (
    <AccountPage lang={lang} t={t} toggleLang={toggleLang} title={t.signupTitle} sub={t.signupSub}>
      <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
        <Input label={t.name} autoComplete="name" maxLength={NAME_MAX} placeholder={t.namePlaceholder} hint={t.nameHint} {...field('name', typedName)} />
        <Input label={t.phone} type="tel" inputMode="numeric" autoComplete="tel" placeholder={t.phonePlaceholder} {...field('phone', typedPhone)} />
        <Input label={t.village} maxLength={PLACE_MAX} placeholder={t.villagePlaceholder} {...field('village')} />
        <PinInput t={t} label={t.newPin} autoComplete="new-password" placeholder={t.pinPlaceholder} hint={t.newPinHint} {...field('pin')} />

        {error ? <ErrorBox error={error} /> : null}

        <Button kind="main" type="submit" loading={saving} className="w-full md:min-h-12 md:text-base">
          {t.signupBtn}
        </Button>
      </form>

      <p className="mt-8 border-t border-line pt-5 text-base text-muted">
        {t.haveAccount}{' '}
        <Link to="/login" state={{ add }} className="font-semibold text-brand underline underline-offset-4">
          {t.loginBtn}
        </Link>
      </p>
    </AccountPage>
  );
}
