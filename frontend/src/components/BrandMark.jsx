import clsx from 'clsx'

export default function BrandMark({ className, light = false }) {
  return (
    <span className={clsx('inline-flex items-center gap-2.5', className)}>
      <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden>
        <rect width="32" height="32" rx="10" fill={light ? '#d4ec5c' : '#1f3a24'} />
        <path d="M8 22c3-7 8-11 16-12-1 8-5 13-12 14" fill="none" stroke={light ? '#1f3a24' : '#d4ec5c'} strokeWidth="2.4" strokeLinecap="round" />
        <path d="M8 24l8-8" stroke={light ? '#1f3a24' : '#d4ec5c'} strokeWidth="2.4" strokeLinecap="round" />
      </svg>
      <span className={clsx('text-[1.1875rem] font-semibold tracking-[-0.02em]', light ? 'text-white' : 'text-ink')}>Dharti AI</span>
    </span>
  )
}
