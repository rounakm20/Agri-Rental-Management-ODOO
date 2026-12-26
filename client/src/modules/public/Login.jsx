import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Button, Card, ErrorBox, Input } from '../../components/index.js';
import { homeForRole, useAuth } from '../../lib/auth.jsx';
import { cleanPhone } from '../../lib/format.js';
import { PublicHeader } from './PublicHeader.jsx';
import { useLang } from './useLang.js';

export function Login() {
  const { lang, t, toggleLang } = useLang();
  const { login } = useAuth();
  const navigate = useNavigate();

  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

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
      const user = await login(cleaned, pin.trim());
      navigate(homeForRole(user.role), { replace: true });
    } catch (err) {
      setError(err?.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-page text-ink">
      <PublicHeader lang={lang} t={t} toggleLang={toggleLang} showBookButton={false} />

      <main className="mx-auto max-w-md space-y-6 px-4 py-10 sm:px-6">
        <div>
          <Link to="/" className="text-sm font-medium text-brand hover:underline">
            {t.backHome}
          </Link>
          <h1 className="mt-2 text-2xl font-semibold text-ink">{t.loginTitle}</h1>
          <p className="mt-1 text-sm text-muted">{t.loginSub}</p>
        </div>

        <Card>
          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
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
            <Input
              label={t.pin}
              type="password"
              inputMode="numeric"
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

            <Button kind="main" type="submit" loading={loading} className="w-full">
              {t.loginBtn}
            </Button>
          </form>
        </Card>

        {import.meta.env.VITE_USE_MOCK === 'true' ? (
          <div className="rounded-lg border border-line bg-card p-4 text-xs text-muted">
            <p className="font-medium text-ink">{t.demoTitle}</p>
            <ul className="mt-2 space-y-1 tabular-nums">
              <li>{t.ownerRole}: 9000000001 / 1111</li>
              <li>{t.staffRole}: 9000000002 / 2222</li>
              <li>{t.operatorRole}: 9000000003 / 3333</li>
            </ul>
          </div>
        ) : null}
      </main>
    </div>
  );
}
