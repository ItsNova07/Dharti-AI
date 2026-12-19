import clsx from 'clsx'
import { RotateCw } from 'lucide-react'
import Button from './Button.jsx'

/** White working surface. Larger radius than cards inside it. */
export function Panel({ title, description, actions, className, bodyClassName, children, as: Tag = 'section' }) {
  return (
    <Tag className={clsx('rounded-[var(--radius-panel)] bg-surface', className)}>
      {title || actions ? (
        <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 px-5 pt-5 sm:px-6">
          <div className="min-w-0">
            {title ? <h2 className="text-[1.0625rem] font-semibold tracking-[-0.01em]">{title}</h2> : null}
            {description ? <p className="mt-0.5 text-[0.8125rem] text-ink-soft">{description}</p> : null}
          </div>
          {actions ? <div className={clsx('flex items-center gap-2', !title && 'w-full sm:justify-end')}>{actions}</div> : null}
        </header>
      ) : null}
      <div className={clsx('px-5 pt-4 pb-5 sm:px-6 sm:pb-6', bodyClassName)}>{children}</div>
    </Tag>
  )
}

export function PageHeader({ title, description, actions }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0 max-w-[60ch]">
        <h1 className="text-[2rem] leading-[1.1] font-light tracking-[-0.03em] sm:text-[2.5rem]">{title}</h1>
        {description ? <p className="mt-2 text-[0.9375rem] text-ink-soft">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  )
}

/** Pill tabs, lime for the selected option (from the brand reference). */
export function SegmentedControl({ options, value, onChange, label, size = 'md', className }) {
  return (
    <div role="radiogroup" aria-label={label} className={clsx('inline-flex rounded-full bg-paper p-1', className)}>
      {options.map((opt) => {
        const selected = opt.value === value
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(opt.value)}
            className={clsx(
              'press rounded-full font-semibold transition-colors',
              size === 'sm' ? 'h-7 px-3 text-[0.75rem]' : 'h-8 px-4 text-[0.8125rem]',
              selected ? 'bg-lime text-lime-ink' : 'text-ink-soft hover:text-ink',
            )}
          >
            {opt.label}
            {opt.count != null ? <span className="tabular ml-1.5 opacity-60">{opt.count}</span> : null}
          </button>
        )
      })}
    </div>
  )
}

export function Skeleton({ className }) {
  return <div className={clsx('animate-pulse rounded-xl bg-paper-deep/70', className)} aria-hidden />
}

export function EmptyState({ icon: Icon, title, body, action, className }) {
  return (
    <div className={clsx('flex flex-col items-center px-6 py-12 text-center', className)}>
      {Icon ? (
        <div className="mb-4 grid size-12 place-items-center rounded-full bg-field-100 text-field-600">
          <Icon className="size-5" strokeWidth={1.75} aria-hidden />
        </div>
      ) : null}
      <p className="text-[1rem] font-semibold">{title}</p>
      {body ? <p className="mt-1 max-w-[42ch] text-[0.875rem] text-ink-soft">{body}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  )
}

export function ErrorState({ error, onRetry, className }) {
  return (
    <div className={clsx('flex flex-col items-start gap-3 rounded-[var(--radius-card)] bg-clay-soft/60 p-5', className)} role="alert">
      <div>
        <p className="font-semibold text-clay">Couldn&apos;t load this</p>
        <p className="mt-0.5 text-[0.875rem] text-ink-soft">{error?.message ?? 'Something went wrong.'}</p>
      </div>
      {onRetry ? (
        <Button variant="outline" size="sm" icon={RotateCw} onClick={() => onRetry()}>
          Try again
        </Button>
      ) : null}
    </div>
  )
}

/** Label + value pair for read-only details. */
export function Detail({ label, children, className }) {
  return (
    <div className={clsx('min-w-0', className)}>
      <dt className="text-[0.75rem] text-ink-soft">{label}</dt>
      <dd className="mt-0.5 truncate text-[0.9375rem] font-medium">{children}</dd>
    </div>
  )
}
