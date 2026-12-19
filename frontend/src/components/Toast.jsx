import clsx from 'clsx'
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react'
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react'

const ToastContext = createContext(null)

const ICONS = { success: CheckCircle2, error: AlertTriangle, info: Info }
const ICON_COLORS = { success: 'text-lime', error: 'text-[#f0a493]', info: 'text-white/70' }

/** useToast().show({ tone: 'success', title: 'Booking verified', body: 'B-1044 is in the queue.' }) */
export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>')
  return ctx
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const seq = useRef(0)

  const dismiss = useCallback((id) => {
    setToasts((list) => list.map((t) => (t.id === id ? { ...t, leaving: true } : t)))
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 200)
  }, [])

  const show = useCallback(
    ({ tone = 'info', title, body, duration = tone === 'error' ? 7000 : 4500 }) => {
      const id = ++seq.current
      setToasts((list) => [...list.slice(-2), { id, tone, title, body }])
      if (duration) setTimeout(() => dismiss(id), duration)
      return id
    },
    [dismiss],
  )

  const value = useMemo(() => ({ show, dismiss }), [show, dismiss])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-50 flex flex-col items-center gap-2 px-4 lg:inset-x-auto lg:right-6 lg:bottom-6 lg:items-end"
        aria-live="polite"
      >
        {toasts.map((t) => {
          const Icon = ICONS[t.tone]
          return (
            <div
              key={t.id}
              role={t.tone === 'error' ? 'alert' : 'status'}
              className={clsx(
                'pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-2xl bg-field-950/95 py-3 pr-2 pl-4 text-white shadow-[0_12px_32px_-12px_rgb(19_37_26/0.55)] backdrop-blur',
                t.leaving ? 'translate-y-1 opacity-0 transition duration-200' : 'animate-[rise-in_260ms_var(--ease-out-soft)]',
              )}
            >
              <Icon className={clsx('mt-0.5 size-[1.125rem] shrink-0', ICON_COLORS[t.tone])} strokeWidth={2} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-[0.875rem] font-semibold">{t.title}</p>
                {t.body ? <p className="mt-0.5 text-[0.8125rem] leading-snug text-white/70">{t.body}</p> : null}
              </div>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                className="grid size-7 shrink-0 place-items-center rounded-full text-white/60 hover:bg-white/10 hover:text-white"
                aria-label="Dismiss"
              >
                <X className="size-3.5" />
              </button>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}
