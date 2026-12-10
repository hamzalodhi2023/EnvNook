import { Link } from 'react-router-dom';

/** The EnvNook mark. Same identity as before: indigo tile with the EN monogram. */
export function LogoMark({ className = '' }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] bg-brand text-[13px] font-bold tracking-tight text-white ${className}`}
    >
      EN
    </span>
  );
}

export function Brand({ to = '/', subtitle }: { to?: string; subtitle?: string }) {
  return (
    <Link to={to} className="inline-flex items-center gap-2.5">
      <LogoMark />
      <span className="flex flex-col leading-none">
        <span className="text-[15px] font-semibold tracking-tight text-ink">EnvNook</span>
        {subtitle ? <span className="mt-0.5 text-[11px] text-ink-faint">{subtitle}</span> : null}
      </span>
    </Link>
  );
}
