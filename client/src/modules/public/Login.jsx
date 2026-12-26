import { useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router';
import { Button, ErrorBox, Input } from '../../components/index.js';
import { homeForRole, useAuth } from '../../lib/auth.jsx';
import { CONFIG } from '../../lib/config.js';
import { typedPhone } from '../../lib/limits.js';
import { cleanPhone } from '../../lib/format.js';
import { AccountPage, PinInput } from './AccountPage.jsx';
import { useLang } from './useLang.js';

const ROLES = ['farmer', 'staff', 'operator', 'owner'];
const ROLE_KEY = 'dharti_login_role';

// The same person mostly uses the same phone, so the last choice is kept
function lastRole() {
  try {
    const saved = window.localStorage.getItem(ROLE_KEY);
    return ROLES.includes(saved) ? saved : 'farmer';
  } catch {
    return 'farmer';
  }
}

const DEMO = [
  { role: 'owner', phone: '9000000001', pin: '1111' },
  { role: 'staff', phone: '9000000002', pin: '2222' },
  { role: 'operator', phone: '9000000003', pin: '3333' },
];

export function Login() {
  const { lang, t, toggleLang } = useLang();
  const { user, loading: checking, login } = useAuth();
  const add = useLocation().state?.add; // a booking to put in the farmer's account

  const [role, setRole] = useState(lastRole);
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  // Logged in, now or before: go straight to work
  if (!checking && user) return <Navigate to={homeForRole(user.role)} state={{ add }} replace />;

  const chooseRole = (next) => {
    setRole(next);
    setError(null);
    try {
      window.localStorage.setItem(ROLE_KEY, next);
    } catch {
      // ignore storage errors
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleaned = cleanPhone(phone);
    const nextErrors = {};
    if (!/^\d{10}$/.test(cleaned)) nextErrors.phone = t.errPhone;
    if (!pin.trim()) nextErrors.pin = t.errPin;
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setLoading(true);
    setError(null);
    try {
      await login(cleaned, pin.trim(), role);
    } catch (err) {
      const known = { 401: t.errWrongLogin, 409: t.errWrongRole, 429: t.errTooMany };
      setError(known[err?.status] || err?.message || t.errWrongLogin);
      setLoading(false);
    }
  };

  const fillDemo = (demo) => {
    chooseRole(demo.role);
    setPhone(demo.phone);
    setPin(demo.pin);
    setFieldErrors({});
    setError(null);
  };

  return (
    <AccountPage lang={lang} t={t} toggleLang={toggleLang} title={t.loginTitle} sub={t.loginSub}>
      <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-ink">{t.chooseRole}</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {ROLES.map((r) => (
              <label
                key={r}
                className={`flex min-h-12 cursor-pointer items-center justify-center rounded-lg border px-2 text-base font-medium transition-colors duration-150 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand ${
                  role === r ? 'border-brand bg-brand text-butter' : 'border-line bg-card text-ink hover:border-brand'
                }`}
              >
                <input type="radio" name="role" value={r} checked={role === r} onChange={() => chooseRole(r)} className="sr-only" />
                {t[`${r}Role`]}
              </label>
            ))}
          </div>
        </fieldset>
        <Input
          label={t.phone}
          type="tel"
          inputMode="numeric"
          autoComplete="tel"
          placeholder={t.phonePlaceholder}
          value={phone}
          onChange={(e) => {
            setPhone(typedPhone(e.target.value));
            setFieldErrors((prev) => ({ ...prev, phone: undefined }));
          }}
          error={fieldErrors.phone}
        />
        <PinInput
          t={t}
          label={t.pin}
          autoComplete="current-password"
          placeholder={t.pinPlaceholder}
          value={pin}
          onChange={(e) => {
            setPin(e.target.value);
            setFieldErrors((prev) => ({ ...prev, pin: undefined }));
          }}
          error={fieldErrors.pin}
        />

        {error ? <ErrorBox error={error} /> : null}

        <Button kind="main" type="submit" loading={loading} className="w-full md:min-h-12 md:text-base">
          {t.loginBtn}
        </Button>
      </form>

      <div className="mt-8 space-y-1 border-t border-line pt-5 text-base text-muted">
        <p>
          {t.noAccount}{' '}
          <Link to="/signup" state={{ add }} className="font-semibold text-brand underline underline-offset-4">
            {t.signupBtn}
          </Link>
        </p>
        <p>
          {t.forgotPin}{' '}
          <a href={`tel:${CONFIG.phone}`} className="font-semibold text-brand underline underline-offset-4">
            {CONFIG.phoneDisplay}
          </a>
        </p>
        <p>
          {t.rentWithout}{' '}
          <Link to="/rent" className="font-semibold text-brand underline underline-offset-4">
            {t.heroBook}
          </Link>
        </p>
      </div>

      {import.meta.env.VITE_USE_MOCK === 'true' ? (
        <div className="mt-8">
          <p className="text-sm text-muted">{t.demoTitle}</p>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {DEMO.map((demo) => (
              <button
                key={demo.role}
                type="button"
                onClick={() => fillDemo(demo)}
                className="min-h-12 cursor-pointer rounded-lg border border-line bg-butter px-2 text-base font-medium text-brand transition-colors duration-150 hover:border-brand"
              >
                {t[`${demo.role}Role`]}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </AccountPage>
  );
}
