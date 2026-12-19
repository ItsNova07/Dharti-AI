import clsx from 'clsx'

export default function Spinner({ className }) {
  return (
    <svg viewBox="0 0 24 24" className={clsx('animate-[spin_0.8s_linear_infinite]', className)} aria-hidden>
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2.5" />
      <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  )
}
