import clsx from 'clsx'
import { useEffect, useRef } from 'react'
import { Search, X } from 'lucide-react'

/** Lower-case, accent-free text so "Kamla" matches "kamla" and partial words. */
const normalise = (value) =>
  String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

/** True if every word of `query` appears in at least one of `fields`. */
export function matchesSearch(query, fields) {
  const words = normalise(query).split(/\s+/).filter(Boolean)
  if (!words.length) return true
  const haystack = fields.map(normalise).join(' ')
  return words.every((w) => haystack.includes(w))
}

/**
 * Search box. Press "/" anywhere on the page to jump to it; Escape clears it.
 * Only one SearchField per page should set `shortcut`.
 */
export default function SearchField({ value, onChange, placeholder = 'Search', label = 'Search', shortcut = true, className }) {
  const ref = useRef(null)

  useEffect(() => {
    if (!shortcut) return undefined
    const onKey = (e) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable
      if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey) {
        e.preventDefault()
        ref.current?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [shortcut])

  return (
    <div className={clsx('relative', className)}>
      <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-faint" strokeWidth={1.8} aria-hidden />
      <input
        ref={ref}
        type="search"
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && value) {
            e.preventDefault()
            onChange('')
          }
        }}
        placeholder={placeholder}
        className="h-10 w-full rounded-full bg-surface pr-16 pl-10 text-[0.875rem] ring-1 ring-inset ring-line transition-shadow placeholder:text-ink-faint hover:ring-ink-faint/60 focus:ring-2 focus:ring-field-600 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
      />
      {value ? (
        <button
          type="button"
          onClick={() => {
            onChange('')
            ref.current?.focus()
          }}
          className="absolute top-1/2 right-1.5 grid size-7 -translate-y-1/2 place-items-center rounded-full text-ink-soft hover:bg-inset hover:text-ink"
          aria-label="Clear search"
        >
          <X className="size-3.5" />
        </button>
      ) : shortcut ? (
        <kbd className="pointer-events-none absolute top-1/2 right-3 hidden -translate-y-1/2 rounded-md bg-inset px-1.5 py-0.5 text-[0.6875rem] font-semibold text-ink-faint ring-1 ring-line sm:block">
          /
        </kbd>
      ) : null}
    </div>
  )
}

export function NoMatches({ query, onClear }) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      <p className="font-semibold">Nothing matches &ldquo;{query}&rdquo;</p>
      <p className="mt-1 text-[0.875rem] text-ink-soft">Try a farmer&apos;s name, a village or an ID like B-1041.</p>
      <button type="button" onClick={onClear} className="mt-3 text-[0.875rem] font-semibold text-field-600 underline-offset-2 hover:underline">
        Clear search
      </button>
    </div>
  )
}
