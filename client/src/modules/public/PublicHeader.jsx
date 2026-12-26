import { Link } from 'react-router';
import { Tractor } from 'lucide-react';
import { CONFIG } from '../../lib/config.js';

export function PublicHeader({ lang, t, toggleLang, showBookButton = true }) {
  return (
    <header className="no-print sticky top-0 z-20 border-b border-line bg-card">
      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-2 px-4 sm:px-6">
        <Link to="/" className="flex min-w-0 items-center gap-2 text-ink">
          <Tractor className="h-5 w-5 shrink-0 text-brand" aria-hidden="true" />
          <span className="truncate text-sm font-semibold sm:text-base">
            {lang === 'hi' ? CONFIG.businessNameHi : CONFIG.businessName}
          </span>
        </Link>

        <nav className="flex items-center gap-2 sm:gap-4" aria-label="Public navigation">
          <a
            href="/#machines"
            className="hidden text-sm font-medium text-muted transition-colors duration-150 hover:text-ink md:inline"
          >
            {t.navMachines}
          </a>
          <a
            href="/#how-it-works"
            className="hidden text-sm font-medium text-muted transition-colors duration-150 hover:text-ink md:inline"
          >
            {t.navHow}
          </a>
          <Link
            to="/login"
            className="hidden text-sm font-medium text-muted transition-colors duration-150 hover:text-ink sm:inline"
          >
            {t.navStaff}
          </Link>

          <button
            type="button"
            onClick={toggleLang}
            className="min-h-10 cursor-pointer rounded-lg border border-line bg-card px-3 text-sm font-medium text-ink transition-colors duration-150 hover:bg-page"
          >
            {t.langSwitch}
          </button>

          {showBookButton ? (
            <Link
              to="/rent"
              className="hidden min-h-10 items-center justify-center rounded-lg border border-brand bg-brand px-4 text-sm font-medium text-white transition-colors duration-150 hover:opacity-90 sm:inline-flex"
            >
              {t.navBook}
            </Link>
          ) : null}
        </nav>
      </div>
    </header>
  );
}
