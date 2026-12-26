import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Button, ErrorBox, useToast } from '../../components/index.js';
import { homeForRole, useAuth } from '../../lib/auth.jsx';
import { AccountPage, PinInput } from './AccountPage.jsx';
import { useLang } from './useLang.js';

// For everyone with a login. Someone who still has the starting PIN comes here first.
export function ChangePin() {
  const { lang, t, toggleLang } = useLang();
  const { user, changePin } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [form, setForm] = useState({ current: '', next: '', again: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const field = (key) => ({
    t,
    value: form[key],
    error: errors[key],
    onChange: (e) => {
      const { value } = e.target;
      setForm((prev) => ({ ...prev, [key]: value.replace(/\D/g, '') }));
      setErrors((prev) => ({ ...prev, [key]: undefined }));
    },
  });

  const handleSubmit = async (e) => {
    e.preventDefault();
    const nextErrors = {};
    if (!/^\d{4,6}$/.test(form.current)) nextErrors.current = t.errPin;
    if (!/^\d{4,6}$/.test(form.next)) nextErrors.next = t.errNewPin;
    else if (form.next === form.current) nextErrors.next = t.errSamePin;
    if (form.again !== form.next) nextErrors.again = t.errPinAgain;
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    setError(null);
    try {
      await changePin(form.current, form.next);
      toast(t.pinChanged);
      navigate(homeForRole(user.role), { replace: true });
    } catch (err) {
      const known = {
        'The current PIN is wrong': t.errCurrentPin,
        'This PIN is too easy to guess. Choose another one.': t.errEasyPin,
        'This is the starting PIN. Choose your own PIN.': t.errSamePin,
      };
      setError(known[err?.message] || (err?.status === 429 ? t.errTooMany : err?.message));
      setSaving(false);
    }
  };

  return (
    <AccountPage lang={lang} t={t} toggleLang={toggleLang} title={t.changePinTitle} sub={user.must_change_pin ? t.firstPinSub : t.changePinSub}>
      <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
        <PinInput label={user.must_change_pin ? t.startPin : t.currentPin} autoComplete="current-password" {...field('current')} />
        <PinInput label={t.newPin} autoComplete="new-password" hint={t.newPinHint} {...field('next')} />
        <PinInput label={t.newPinAgain} autoComplete="new-password" {...field('again')} />
        {error ? <ErrorBox error={error} /> : null}
        <Button kind="main" type="submit" loading={saving} className="w-full md:min-h-12 md:text-base">
          {t.savePin}
        </Button>
      </form>
    </AccountPage>
  );
}
