import { useCallback, useLayoutEffect, useRef } from 'react'

/**
 * Animates list items sliding to their new places when the order changes (FLIP).
 *   const itemRef = useReorderAnimation()
 *   <li ref={itemRef(item.id)}>
 * Uses offsetTop, so page scrolling between renders doesn't throw it off.
 */
export function useReorderAnimation() {
  const nodes = useRef(new Map())
  const previous = useRef(new Map())

  useLayoutEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const next = new Map()
    nodes.current.forEach((el, key) => {
      const top = el.offsetTop
      next.set(key, top)
      const before = previous.current.get(key)
      if (before != null && before !== top && !reduce) {
        el.animate([{ transform: `translateY(${before - top}px)` }, { transform: 'translateY(0)' }], {
          duration: 420,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        })
      }
    })
    previous.current = next
  })

  return useCallback(
    (key) => (el) => {
      if (el) nodes.current.set(key, el)
      else nodes.current.delete(key)
    },
    [],
  )
}
