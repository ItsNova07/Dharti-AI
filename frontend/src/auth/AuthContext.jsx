import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { can, restoreSession, ROLES, signIn as authSignIn, signOut as authSignOut, STORAGE_KEY } from '../services/auth.js'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [session, setSession] = useState(() => restoreSession())
  // True after a deliberate sign-out, so the next login starts from the role's home page.
  const [signedOut, setSignedOut] = useState(false)

  useEffect(() => {
    if (!session?.expires_at) return
    const expiresAt = session.expires_at * 1000
    const checkExpiry = () => {
      if (Date.now() >= expiresAt) {
        authSignOut()
        setSession(null)
      }
    }
    const timer = window.setTimeout(checkExpiry, Math.max(0, expiresAt - Date.now()))
    document.addEventListener('visibilitychange', checkExpiry)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', checkExpiry)
    }
  }, [session])

  useEffect(() => {
    const onStorage = (e) => {
      if (e.key === STORAGE_KEY && !e.newValue) {
        authSignOut()
        setSignedOut(true)
        setSession(null)
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const signIn = useCallback(async (email, password) => {
    const next = await authSignIn(email, password)
    setSignedOut(false)
    setSession(next)
    return next
  }, [])

  const signOut = useCallback(() => {
    authSignOut()
    setSignedOut(true)
    setSession(null)
  }, [])

  const value = useMemo(
    () => ({ user: session?.user ?? null, signedOut, signIn, signOut, can: (action) => can(session?.user, action) }),
    [session, signedOut, signIn, signOut],
  )
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}

/**
 * Wrap a route so only signed-in users with one of `roles` can open it.
 * Signed-out people go to /login and come back afterwards; other roles go to their own home.
 */
export function RequireRole({ roles, children }) {
  const { user, signedOut } = useAuth()
  const location = useLocation()
  if (!user) {
    if (signedOut) return <Navigate to="/login" replace />
    const next = encodeURIComponent(location.pathname + location.search)
    return <Navigate to={`/login?next=${next}`} replace />
  }
  if (!roles.includes(user.role)) return <Navigate to={ROLES[user.role]?.home ?? '/login'} replace />
  return children
}
