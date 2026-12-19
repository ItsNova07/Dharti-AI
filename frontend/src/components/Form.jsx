import clsx from 'clsx'
import { useId } from 'react'
import { AlertCircle } from 'lucide-react'

const controlBase =
  'w-full rounded-[var(--radius-control)] bg-surface px-3.5 text-[0.9375rem] text-ink ring-1 ring-inset transition-[box-shadow,background-color] duration-150 placeholder:text-ink-faint focus:outline-none focus:ring-2 disabled:bg-inset disabled:text-ink-soft'

const stateRing = (error, flagged) =>
  error
    ? 'ring-clay/60 focus:ring-clay bg-clay-soft/30'
    : flagged
      ? 'ring-amber/50 focus:ring-amber bg-amber-soft/35'
      : 'ring-line hover:ring-ink-faint/60 focus:ring-field-600'

/**
 * Label + control + hint/error, wired for screen readers.
 * `flagged` marks a field the AI couldn't fill (amber); `error` is a validation message (clay).
 */
export function FormField({ label, hint, error, flagged, flagText = 'Not in the request', children, className }) {
  const id = useId()
  const describedBy = error || hint || flagged ? `${id}-note` : undefined
  return (
    <div className={clsx('flex flex-col gap-1.5', className)}>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-[0.8125rem] font-semibold text-ink">
          {label}
        </label>
        {flagged && !error ? (
          <span className="text-[0.75rem] font-medium text-amber">{flagText}</span>
        ) : null}
      </div>
      {children({ id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined, error, flagged })}
      {error ? (
        <p id={`${id}-note`} className="flex items-start gap-1.5 text-[0.8125rem] leading-snug text-clay" role="alert">
          <AlertCircle className="mt-px size-3.5 shrink-0" strokeWidth={2} aria-hidden />
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-note`} className="text-[0.8125rem] leading-snug text-ink-soft">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

export function TextInput({ error, flagged, className, ...props }) {
  return <input className={clsx(controlBase, 'h-11', stateRing(error, flagged), className)} {...props} />
}

export function Select({ error, flagged, className, children, ...props }) {
  return (
    <div className="relative">
      <select
        className={clsx(controlBase, 'h-11 appearance-none pr-9', stateRing(error, flagged), className)}
        {...props}
      >
        {children}
      </select>
      <svg viewBox="0 0 16 16" className="pointer-events-none absolute top-1/2 right-3.5 size-3.5 -translate-y-1/2 text-ink-soft" aria-hidden>
        <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  )
}

export function TextArea({ error, flagged, className, ...props }) {
  return <textarea className={clsx(controlBase, 'min-h-20 py-2.5 leading-relaxed', stateRing(error, flagged), className)} {...props} />
}

/** Input with a fixed unit on the right ("acres", "₹"). */
export function UnitInput({ unit, prefix, error, flagged, className, ...props }) {
  return (
    <div className="relative">
      {prefix ? (
        <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-soft">{prefix}</span>
      ) : null}
      <input
        className={clsx(controlBase, 'tabular h-11', prefix && 'pl-8', unit && 'pr-16', stateRing(error, flagged), className)}
        {...props}
      />
      {unit ? (
        <span className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-[0.8125rem] text-ink-soft">{unit}</span>
      ) : null}
    </div>
  )
}
