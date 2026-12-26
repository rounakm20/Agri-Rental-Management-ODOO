import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { Eye, EyeOff } from 'lucide-react';
import { Button, ErrorBox, Input } from '../../components/index.js';
import { homeForRole, useAuth } from '../../lib/auth.jsx';
import { cleanPhone } from '../../lib/format.js';
import { MachineArt } from './MachineArt.jsx';
import { PublicHeader } from './PublicHeader.jsx';
import { useLang } from './useLang.js';

const DEMO = [
  { role: 'ownerRole', phone: '9000000001', pin: '1111' },
  { role: 'staffRole', phone: '9000000002', pin: '2222' },
  { role: 'operatorRole', phone: '9000000003', pin: '3333' },
];

export function Login() {
  const { lang, t, toggleLang } = useLang();
  const { user, loading: checking, login } = useAuth();
  const navigate = useNavigate();

  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  // Already logged in: go straight to work
  if (!checking && user) return <Navigate to={homeForRole(user.role)} replace />;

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
      const loggedIn = await login(cleaned, pin.trim());
      navigate(homeForRole(loggedIn.role), { replace: true });
    } catch (err) {
      setError(err?.status === 401 ? t.errWrongLogin : err?.message || t.errWrongLogin);
      setLoading(false);
    }
  };

  const fillDemo = (demo) => {
    setPhone(demo.phone);
    setPin(demo.pin);
    setFieldErrors({});
    setError(null);
  };

  return (
    <div className="flex min-h-screen flex-col bg-page text-ink">
      <PublicHeader lang={lang} t={t} toggleLang={toggleLang} />

      <main className="grid flex-1 lg:grid-cols-2">
        <div className="hidden flex-col justify-between overflow-hidden bg-brand px-12 pt-16 text-butter lg:flex">
          <p className="max-w-lg font-display text-5xl leading-snug">{t.loginAside}</p>
          <MachineArt kind="tractor" onDark className="block w-full max-w-xl" />
        </div>

        <div className="flex items-start justify-center px-4 py-10 sm:px-6 lg:items-center">
          <div className="w-full max-w-md">
            <h1 className="font-display text-3xl leading-snug text-brand sm:text-4xl sm:leading-snug">{t.loginTitle}</h1>
            <p className="mt-1 text-base text-muted">{t.loginSub}</p>

            <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
              <Input
                label={t.phone}
                type="tel"
                inputMode="numeric"
                autoComplete="tel"
                placeholder={t.phonePlaceholder}
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  setFieldErrors((prev) => ({ ...prev, phone: undefined }));
                }}
                error={fieldErrors.phone}
              />
              <div className="relative">
                <Input
                  label={t.pin}
                  type={showPin ? 'text' : 'password'}
                  inputMode="numeric"
                  autoComplete="current-password"
                  placeholder={t.pinPlaceholder}
                  className="pr-14"
                  value={pin}
                  onChange={(e) => {
                    setPin(e.target.value);
                    setFieldErrors((prev) => ({ ...prev, pin: undefined }));
                  }}
                  error={fieldErrors.pin}
                />
                <button
                  type="button"
                  onClick={() => setShowPin((v) => !v)}
                  aria-label={showPin ? t.hidePin : t.showPin}
                  className="absolute top-6.5 right-0 flex h-12 w-12 cursor-pointer items-center justify-center rounded-lg text-muted hover:text-ink md:h-10"
                >
                  {showPin ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
                </button>
              </div>

              {error ? <ErrorBox error={error} /> : null}

              <Button kind="main" type="submit" loading={loading} className="w-full md:min-h-12 md:text-base">
                {t.loginBtn}
              </Button>
            </form>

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
                      {t[demo.role]}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <p className="mt-8 border-t border-line pt-5 text-base text-muted">
              {t.loginFarmer}{' '}
              <Link to="/rent" className="font-semibold text-brand underline underline-offset-4">
                {t.heroBook}
              </Link>
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
