import { afterEach, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.resetModules()
})

it('shares a single refresh across three concurrent unauthorized requests', async () => {
  vi.stubEnv('VITE_USE_MOCKS', 'false')
  vi.stubEnv('VITE_SUPABASE_URL', 'https://example.test')
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'test')
  const storage = new Map()
  vi.stubGlobal('localStorage', {
    getItem: key => storage.get(key),
    setItem: (key, value) => storage.set(key, value),
  })
  vi.stubGlobal('window', new EventTarget())
  storage.set('krishora.live.session', JSON.stringify({
    access_token: 'old', refresh_token: 'refresh', user: { name: 'Demo', role: 'staff' },
  }))
  let refreshes = 0
  vi.stubGlobal('fetch', async (url, options) => {
    if (url.includes('grant_type=refresh_token')) {
      refreshes++
      return Response.json({ access_token: 'new', refresh_token: 'next', user: { app_metadata: { role: 'staff' } } })
    }
    return Response.json({}, { status: options.headers.Authorization === 'Bearer new' ? 200 : 401 })
  })
  const { restoreSession } = await import('./auth.js')
  const { api } = await import('./api.js')
  restoreSession()
  await Promise.all([api.health(), api.health(), api.health()])
  expect(refreshes).toBe(1)
})
