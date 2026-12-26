import { useState } from 'react';
import { NavLink, Link, useNavigate } from 'react-router';
import { KeyRound, LogOut, Menu, Tractor, X } from 'lucide-react';
import { useAuth } from '../lib/auth.jsx';
import { CONFIG } from '../lib/config.js';
import { toggleLang, tr, useAppLang } from '../lib/lang.js';
import FollowUpBell from '../modules/crm/FollowUpBell.jsx';

export function Layout({ nav = [], children }) {
  const lang = useAppLang();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);

  const visibleNav = nav.filter(
    (item) => !item.roles || (user && item.roles.includes(user.role))
  );

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const renderLinks = (onNavigate) => (
    <nav className="space-y-1" aria-label="Main navigation">
      {visibleNav.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex min-h-11 md:min-h-10 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-150 ${
                isActive
                  ? 'bg-butter text-brand'
                  : 'text-butter/85 hover:bg-brand-deep hover:text-butter'
              }`
            }
          >
            {Icon ? <Icon className="h-4 w-4 shrink-0" aria-hidden="true" /> : null}
            <span>{tr(item.label)}</span>
          </NavLink>
        );
      })}
    </nav>
  );

  const renderAccount = () => (
    <div className="border-t border-butter/20 p-3">
      <div className="px-3 pb-2">
        <p className="truncate text-sm font-medium text-butter">{user?.name}</p>
        <p className="text-xs capitalize text-butter/75">{tr(user?.role)}</p>
      </div>
      <Link
        to="/change-pin"
        className="mb-2 flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-butter/85 transition-colors duration-150 hover:bg-brand-deep hover:text-butter"
      >
        <KeyRound className="h-4 w-4" aria-hidden="true" />
        {tr('Change PIN')}
      </Link>
      <button
        type="button"
        onClick={handleLogout}
        className="flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-lg border border-butter/40 px-3 text-sm font-medium text-butter transition-colors duration-150 hover:bg-brand-deep"
      >
        <LogOut className="h-4 w-4" aria-hidden="true" />
        {tr('Log out')}
      </button>
    </div>
  );

  return (
    <div className="min-h-screen bg-page text-ink">
      {/* Desktop sidebar */}
      <aside className="no-print on-dark fixed inset-y-0 left-0 z-30 hidden w-60 flex-col bg-brand text-butter lg:flex">
        <div className="flex h-16 items-center gap-2.5 border-b border-butter/20 px-5">
          <Tractor className="h-5 w-5 text-butter" aria-hidden="true" />
          <Link to="/" className="text-base font-semibold text-butter">
            {tr(CONFIG.businessName)}
          </Link>
        </div>
        <div className="flex-1 overflow-y-auto p-3">{renderLinks()}</div>
        {renderAccount()}
      </aside>

      {/* Mobile slide-out drawer */}
      {menuOpen ? (
        <div className="no-print fixed inset-0 z-50 flex lg:hidden" role="dialog" aria-modal="true" aria-label={tr('Menu')}>
          <div
            className="fixed inset-0 bg-ink/40"
            onClick={() => setMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 flex h-full on-dark w-72 max-w-[85vw] flex-col bg-brand text-butter">
            <div className="flex h-16 items-center justify-between border-b border-butter/20 px-4">
              <div className="flex items-center gap-2">
                <Tractor className="h-5 w-5 text-butter" aria-hidden="true" />
                <span className="text-base font-semibold text-butter">{tr(CONFIG.businessName)}</span>
              </div>
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                aria-label={tr('Close menu')}
                className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-lg border border-butter/40 text-butter hover:bg-brand-deep"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3">
              {renderLinks(() => setMenuOpen(false))}
            </div>
            {renderAccount()}
          </aside>
        </div>
      ) : null}

      {/* Main area */}
      <div className="flex min-h-screen flex-col lg:pl-60">
        <header className="no-print sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-line bg-card px-4 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label={tr('Open menu')}
              className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-line bg-card text-ink transition-colors duration-150 hover:bg-page lg:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-2 truncate lg:hidden">
              <Tractor className="h-5 w-5 shrink-0 text-brand" aria-hidden="true" />
              <span className="truncate text-sm font-semibold text-ink">{tr(CONFIG.businessName)}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* The operator's pages have this button themselves */}
            {user?.role === 'operator' ? null : (
              <button
                type="button"
                onClick={toggleLang}
                className="min-h-10 cursor-pointer rounded-lg border border-line bg-card px-3 text-sm font-medium text-ink transition-colors duration-150 hover:bg-page"
              >
                {lang === 'hi' ? 'English' : 'हिंदी'}
              </button>
            )}
            {user && (user.role === 'owner' || user.role === 'staff') ? <FollowUpBell /> : null}
            <div className="hidden text-right sm:block">
              <p className="text-sm font-medium leading-tight text-ink">{user?.name}</p>
              <p className="text-xs capitalize leading-tight text-muted">{tr(user?.role)}</p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="lg:hidden inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-line bg-card px-3 text-sm font-medium text-ink transition-colors duration-150 hover:bg-page"
              aria-label={tr('Log out')}
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">{tr('Log out')}</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
