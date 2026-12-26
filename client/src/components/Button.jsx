import { Loader2 } from 'lucide-react';

const KIND_STYLES = {
  main: 'border border-brand bg-brand text-butter hover:bg-brand-deep',
  plain: 'border border-line bg-card text-ink hover:bg-page',
  danger: 'border border-bad bg-card text-bad hover:bg-bad hover:text-white',
};

export function Button({
  kind = 'plain',
  loading = false,
  disabled = false,
  type = 'button',
  className = '',
  children,
  ...rest
}) {
  const styles = KIND_STYLES[kind] || KIND_STYLES.plain;
  const isDisabled = disabled || loading;

  return (
    <button
      type={type}
      disabled={isDisabled}
      className={`inline-flex min-h-12 md:min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg px-4 py-2 text-base md:text-sm font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50 ${styles} ${className}`}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
      {children}
    </button>
  );
}
