import { Link } from 'react-router';
import { useAuth } from '../../lib/auth.jsx';
import { useApi } from '../../lib/useApi.js';

// Shown with one booking: keep it in the farmer's account, or make an account first.
// details fill the signup form.
export function AccountLink({ t, token, details }) {
  const { user, loading } = useAuth();
  const isFarmer = user?.role === 'farmer';
  const mine = useApi(isFarmer ? '/my/bookings' : null);

  if (loading || (user && !isFarmer) || (isFarmer && !mine.data)) return null;

  const saved = isFarmer && mine.data.some((b) => b.track_token === token);
  const [text, to, state] = saved
    ? [t.seeMyBookings, '/my-bookings', null]
    : isFarmer
    ? [t.addToMine, '/my-bookings', { add: token }]
    : [t.makeAccount, '/signup', { ...details, add: token }];

  return (
    <div className="rounded-lg border border-butter-deep bg-butter p-4 text-center">
      {isFarmer ? null : <p className="mb-1 text-base text-ink">{t.accountWhy}</p>}
      <Link
        to={to}
        state={state}
        className="inline-flex min-h-11 items-center text-base font-semibold text-brand underline underline-offset-4"
      >
        {text}
      </Link>
    </div>
  );
}
