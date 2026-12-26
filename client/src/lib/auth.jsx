import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Navigate, useLocation, Link } from 'react-router';
import { ShieldAlert } from 'lucide-react';
import { api } from './api.js';
import { tr } from './lang.js';

const AuthContext = createContext(null);

export function homeForRole(role) {
  if (role === 'owner') return '/app/dashboard';
  if (role === 'staff') return '/app/tickets';
  if (role === 'operator') return '/app/my-jobs';
  if (role === 'farmer') return '/my-bookings';
  return '/login';
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    api('GET', '/me')
      .then((me) => {
        if (alive) setUser(me || null);
      })
      .catch(() => {
        if (alive) setUser(null);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const login = useCallback(async (phone, pin, role) => {
    const loggedIn = await api('POST', '/login', { phone, pin, role });
    setUser(loggedIn);
    return loggedIn;
  }, []);

  const signup = useCallback(async (farmer) => {
    const made = await api('POST', '/signup', farmer);
    setUser(made);
    return made;
  }, []);

  const changePin = useCallback(async (currentPin, newPin) => {
    setUser(await api('POST', '/change-pin', { current_pin: currentPin, new_pin: newPin }));
  }, []);

  const logout = useCallback(async () => {
    try {
      await api('POST', '/logout');
    } finally {
      setUser(null);
    }
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, signup, changePin, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}

export function ProtectedRoute({ roles, children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-page p-6">
        <p className="text-sm text-muted">{tr('Loading...')}</p>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  // The starting PIN is the same for everyone, so an own one comes first
  if (user.must_change_pin && location.pathname !== '/change-pin') return <Navigate to="/change-pin" replace />;

  if (roles && roles.length > 0 && !roles.includes(user.role)) {
    // The office pages mean nothing to a farmer, so go straight home
    if (user.role === 'farmer') return <Navigate to={homeForRole(user.role)} replace />;
    return (
      <div className="mx-auto max-w-md py-12">
        <div className="rounded-lg border border-line bg-card p-6 text-center">
          <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-lg border border-line text-bad">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <h1 className="text-base font-semibold text-ink">{tr('Not allowed')}</h1>
          <p className="mt-1 text-sm text-muted">
            {tr('Your role ({role}) cannot open this page.', { role: tr(user.role) })}
          </p>
          <div className="mt-4">
            <Link
              to={homeForRole(user.role)}
              className="inline-flex min-h-10 items-center justify-center rounded-lg border border-line bg-card px-4 text-sm font-medium text-ink transition-colors duration-150 hover:bg-page"
            >
              {tr('Go to home')}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return children;
}
