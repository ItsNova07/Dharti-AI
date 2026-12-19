import clsx from 'clsx'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

/**
 * Side sheet on desktop, bottom sheet on phones. Enters and leaves along the same
 * edge, closes on Escape or scrim click, and returns focus to whatever opened it.
 */
export default function Drawer({ open, onClose, title, subtitle, children, footer }) {
  const [mounted, setMounted] = useState(open)
  const [visible, setVisible] = useState(false)
  const panelRef = useRef(null)
  const returnFocus = useRef(null)

  useEffect(() => {
    if (open) {
      returnFocus.current = document.activeElement
      setMounted(true)
      const id = requestAnimationFrame(() => requestAnimationFrame(() => setVisible(true)))
      return () => cancelAnimationFrame(id)
    }
    setVisible(false)
    const t = setTimeout(() => setMounted(false), 320)
    returnFocus.current?.focus?.()
    return () => clearTimeout(t)
  }, [open])

  useEffect(() => {
    if (!mounted) return undefined
    const onKey = (e) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prevOverflow
    }
  }, [mounted, onClose])

  useEffect(() => {
    if (visible) panelRef.current?.focus()
  }, [visible])

  if (!mounted) return null

  return createPortal(
    <div className="fixed inset-0 z-40">
      <div
        className={clsx('absolute inset-0 bg-field-950/35 transition-opacity duration-300', visible ? 'opacity-100' : 'opacity-0')}
        onClick={onClose}
        aria-hidden
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={clsx(
          'absolute flex flex-col bg-surface shadow-[0_24px_64px_-24px_rgb(19_37_26/0.5)] outline-none',
          'transition-transform duration-[320ms] ease-[var(--ease-out-soft)]',
          'inset-x-0 bottom-0 max-h-[88dvh] rounded-t-[var(--radius-panel)]',
          'md:inset-y-3 md:right-3 md:left-auto md:max-h-none md:w-[28rem] md:rounded-[var(--radius-panel)]',
          visible ? 'translate-y-0 md:translate-x-0' : 'translate-y-full md:translate-x-[calc(100%+1rem)] md:translate-y-0',
        )}
      >
        <div className="mx-auto mt-2.5 h-1 w-10 rounded-full bg-line md:hidden" aria-hidden />
        <header className="flex items-start gap-3 px-6 pt-5 pb-4">
          <div className="min-w-0 flex-1">
            <h2 className="text-[1.375rem] font-semibold tracking-[-0.015em]">{title}</h2>
            {subtitle ? <p className="mt-0.5 text-[0.875rem] text-ink-soft">{subtitle}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="press grid size-9 place-items-center rounded-full bg-inset text-ink-soft hover:text-ink"
            aria-label="Close"
          >
            <X className="size-4" />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6">{children}</div>
        {footer ? <div className="border-t border-line px-6 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  )
}
