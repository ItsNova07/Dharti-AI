import clsx from 'clsx'
import { forwardRef } from 'react'
import Spinner from './Spinner.jsx'

const VARIANTS = {
  // Black pill: the default action.
  primary: 'bg-ink text-white hover:bg-field-950 disabled:bg-ink/40',
  // Lime: the one affirmative action on a screen (Verify, Approve, Record payment).
  affirm: 'bg-lime text-lime-ink hover:bg-lime-deep disabled:bg-lime/50 disabled:text-lime-ink/50',
  outline: 'bg-surface text-ink ring-1 ring-inset ring-line hover:bg-inset disabled:text-ink-faint',
  ghost: 'bg-transparent text-ink-soft hover:bg-paper-deep hover:text-ink disabled:text-ink-faint',
  'on-dark': 'bg-white/14 text-white ring-1 ring-inset ring-white/25 hover:bg-white/22 backdrop-blur',
}

const SIZES = {
  sm: 'h-8 px-3.5 text-[0.8125rem] gap-1.5',
  md: 'h-10 px-5 text-[0.875rem] gap-2',
  lg: 'h-12 px-6 text-[0.9375rem] gap-2',
}

/**
 * <Button variant="affirm" loading={saving} icon={Check}>Verify booking</Button>
 * While loading, the label stays in place (so the button doesn't change width)
 * and a spinner replaces the icon.
 */
const Button = forwardRef(function Button(
  { variant = 'primary', size = 'md', icon: Icon, iconRight: IconRight, loading = false, className, children, disabled, type = 'button', ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={clsx(
        'press inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-full font-semibold tracking-[0.005em]',
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...props}
    >
      {loading ? <Spinner className="size-4" /> : Icon ? <Icon className="size-4" strokeWidth={2} aria-hidden /> : null}
      {children}
      {IconRight && !loading ? <IconRight className="size-4" strokeWidth={2} aria-hidden /> : null}
    </button>
  )
})

export default Button

/** Round icon-only button, like the lime arrow buttons in the brand references. */
export function IconButton({ icon: Icon, label, variant = 'outline', className, ...props }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={clsx('press grid size-9 shrink-0 place-items-center rounded-full', VARIANTS[variant], className)}
      {...props}
    >
      <Icon className="size-4" strokeWidth={1.75} aria-hidden />
    </button>
  )
}
