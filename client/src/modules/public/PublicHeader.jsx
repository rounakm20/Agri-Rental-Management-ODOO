import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { LogIn, LogOut, Menu, Tractor, X } from 'lucide-react';
import { homeForRole, useAuth } from '../../lib/auth.jsx';
import { CONFIG } from '../../lib/config.js';

const LINK =
  'rounded-lg px-3 py-2 text-base font-medium text-brand transition-colors duration-150 hover:bg-butter-deep';

export function PublicHeader({ lang, t, toggleLang, showBookButton = true }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  const handleLogout = async () => {
    close();
    await logout();
    navigate('/login', { replace: true });
  };

  // Shown in the bar on a laptop and in the menu on a phone
  const links = (
    <>
      <Link to="/#machines" onClick={close} className={LINK}>
        {t.navMachines}
      </Link>
      <Link to="/#cost" onClick={close} className={LINK}>
        {t.navCost}
      </Link>
      <Link to="/#how-it-works" onClick={close} className={LINK}>
        {t.navHow}
      </Link>
      {user ? (
        <>
          <Link to={homeForRole(user.role)} onClick={close} className={LINK}>
            {user.role === 'farmer' ? t.navMyBookings : t.navMyWork}
          </Link>
          <button type="button" onClick={handleLogout} className={`${LINK} inline-flex cursor-pointer items-center gap-2 text-left`}>
            <LogOut className="h-4 w-4" aria-hidden="true" />
            {t.navLogout}
          </button>
        </>
      ) : (
        <>
          <Link to="/login" onClick={close} className={`${LINK} inline-flex items-center gap-2`}>
            <LogIn className="h-4 w-4" aria-hidden="true" />
            {t.navLogin}
          </Link>
          <Link to="/signup" onClick={close} className={LINK}>
            {t.navSignup}
          </Link>
        </>
      )}
    </>
  );

  return (
    <header className="no-print sticky top-0 z-30 border-b border-butter-deep bg-butter">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:px-6">
        <Link to="/" onClick={close} className="flex min-w-0 items-center gap-2 text-brand">
          <Tractor className="h-7 w-7 shrink-0" aria-hidden="true" />
          <span className="truncate font-display text-xl leading-normal sm:text-2xl">
            {lang === 'hi' ? CONFIG.businessNameHi : CONFIG.businessName}
          </span>
        </Link>

        <div className="flex shrink-0 items-center gap-2">
          <nav className="hidden items-center lg:flex" aria-label="Main">
            {links}
          </nav>
          <button
            type="button"
            onClick={toggleLang}
            className="min-h-11 cursor-pointer rounded-lg border border-brand px-3 text-base font-medium text-brand transition-colors duration-150 hover:bg-butter-deep"
          >
            {t.langSwitch}
          </button>
          {showBookButton ? (
            <Link
              to="/rent"
              className="hidden min-h-11 items-center justify-center rounded-lg bg-brand px-5 text-base font-semibold text-butter transition-colors duration-150 hover:bg-brand-deep sm:inline-flex"
            >
              {t.navBook}
            </Link>
          ) : null}
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-label={t.navMenu}
            className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg border border-brand text-brand lg:hidden"
          >
            {open ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
          </button>
        </div>
      </div>
      {open ? (
        <nav className="absolute inset-x-0 top-full flex flex-col gap-1 border-b border-butter-deep bg-butter p-3 lg:hidden [&>*]:min-h-12 [&>*]:text-lg" aria-label="Main">
          {links}
        </nav>
      ) : null}
    </header>
  );
}
