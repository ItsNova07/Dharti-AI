import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Load data from an api.* function and keep loading/error state next to it.
 *   const drafts = useResource((signal) => api.listDrafts({ signal }), [])
 *   drafts.data, drafts.loading, drafts.error, drafts.reload(), drafts.setData(fn)
 * reload({ quiet: true }) refreshes without flipping back to the loading state.
 */
export function useResource(loader, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: true })
  const controller = useRef(null)
  const loaderRef = useRef(loader)
  loaderRef.current = loader

  const load = useCallback(async ({ quiet = false } = {}) => {
    controller.current?.abort()
    const ctrl = new AbortController()
    controller.current = ctrl
    if (!quiet) setState((s) => ({ ...s, loading: true, error: null }))
    try {
      const data = await loaderRef.current(ctrl.signal)
      if (!ctrl.signal.aborted) setState({ data, error: null, loading: false })
      return data
    } catch (error) {
      if (error.name === 'AbortError') return undefined
      setState((s) => ({ ...s, error, loading: false }))
      return undefined
    }
  }, [])

  useEffect(() => {
    load()
    return () => controller.current?.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)

  const setData = useCallback((update) => {
    setState((s) => ({ ...s, data: typeof update === 'function' ? update(s.data) : update }))
  }, [])

  return { ...state, reload: load, setData }
}
