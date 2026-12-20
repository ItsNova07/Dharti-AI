// Sign-in for office staff, admins and operators.
// Farmers never sign in: they use missed calls, voice notes and SMS.
//
// Mock mode (VITE_USE_MOCKS=true): the sample accounts below.
// Real mode: Supabase Auth's password endpoint, called with the public
// publishable key. The user's role is read from app_metadata.role, which
// Member 2 sets on the server (users can't change app_metadata themselves).

import { ApiError, setAuthToken, setAuthRefreshHandler, USE_MOCKS } from './api.js'

const env = import.meta.env ?? {}
const SUPABASE_URL = (env.VITE_SUPABASE_URL || '').replace(/\/$/, '')
const SUPABASE_KEY = env.VITE_SUPABASE_PUBLISHABLE_KEY || ''
const STORAGE_KEY = 'krishora.session'

export const ROLES = {
  staff: { label: 'Office staff', home: '/admin' },
  admin: { label: 'Admin', home: '/admin' },
  operator: { label: 'Operator', home: '/operator' },
}

// What each role may do in the office dashboard. The backend must enforce the same rules;
// the frontend only hides buttons people can't use.
const PERMISSIONS = {
  verify_booking: ['staff', 'admin'],
  propose_slot: ['staff', 'admin'],
  approve_slot: ['admin'],
  change_priority: ['admin'],
  record_payment: ['staff', 'admin'],
  use_office: ['staff', 'admin'],
}

export const can = (user, action) => Boolean(user && PERMISSIONS[action]?.includes(user.role))

// Synthetic demo accounts for the hackathon. Not real people or credentials.
export const DEMO_PASSWORD = 'krishora-demo'
export const DEMO_ACCOUNTS = [
  { email: 'anjali@krishora.test', name: 'Anjali Sharma', role: 'staff' },
  { email: 'prakash@krishora.test', name: 'Prakash Verma', role: 'admin' },
  { email: 'suresh@krishora.test', name: 'Suresh Kumar', role: 'operator' },
]

export function normalizeRole(role) {
  if (role === 'manager' || role === 'owner') return 'admin'
  return Object.hasOwn(ROLES, role) ? role : null
}

const initialsOf = (name) =>
  name
    .split(' ')
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()

function persist(session) {
  try {
    if (session) localStorage.setItem(STORAGE_KEY, JSON.stringify(session))
    else localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Storage can be unavailable (private mode); the session then lasts for this tab only.
  }
}

/** The saved session, if it hasn't expired. Also restores the API token. */
export function restoreSession() {
  try {
    const session = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
    if (!session || (session.expires_at && session.expires_at * 1000 < Date.now() && !session.refresh_token)) return null
    const role = normalizeRole(session.user?.role)
    if (!role) return null
    session.user.role = role
    setAuthToken(session.access_token)
    return session
  } catch {
    return null
  }
}

const DEMO_REGISTRATIONS = 'krishora.demo.registrations'
const registeredEmails = () => JSON.parse(localStorage.getItem(DEMO_REGISTRATIONS) || '[]')

export async function register(email, password) {
  const address = email.trim().toLowerCase()
  if (USE_MOCKS) {
    const emails = registeredEmails()
    if (DEMO_ACCOUNTS.some((a) => a.email === address) || emails.includes(address)) {
      throw new Error('This demo account already exists. Choose Sign in.')
    }
    localStorage.setItem(DEMO_REGISTRATIONS, JSON.stringify([...emails, address]))
    return 'Demo account created on this browser. Sign in with the demo password shown below.'
  }
  if (!SUPABASE_URL || !SUPABASE_KEY) throw new Error('Registration needs the office Supabase configuration.')
  const response = await fetch(`${SUPABASE_URL}/auth/v1/signup`, {
    method: 'POST',
    headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: address, password }),
  })
  if (!response.ok) {
    const error = await response.json().catch(() => ({}))
    throw new Error(error.msg || error.message || 'Registration failed. Please try again.')
  }
  return 'Check your email for any confirmation instructions. Your office admin must assign a role before you can sign in.'
}

async function mockSignIn(email, password) {
  await new Promise((r) => setTimeout(r, 450))
  const address = email.trim().toLowerCase()
  const account = DEMO_ACCOUNTS.find((a) => a.email === address) ||
    (registeredEmails().includes(address) && { email: address, name: address.split('@')[0], role: 'staff' })
  if (!account || password !== DEMO_PASSWORD) {
    throw new ApiError({ status: 400, message: "That email and password don't match a Krishora account." })
  }
  return {
    access_token: `mock-${account.role}`,
    expires_at: Math.floor(Date.now() / 1000) + 8 * 3600,
    user: { email: account.email, name: account.name, role: account.role },
  }
}

async function supabaseSignIn(email, password) {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    throw new ApiError({ status: 0, message: 'Sign-in isn\'t configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY in .env.local.' })
  }
  let response
  try {
    response = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim(), password }),
    })
  } catch {
    throw new ApiError({ status: 0, message: "Can't reach the sign-in service. Check your internet connection." })
  }
  const body = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new ApiError({ status: response.status, message: "That email and password don't match a Krishora account." })
  }
  const meta = body.user?.app_metadata ?? {}
  const role = normalizeRole(meta.role)
  if (!role) {
    throw new ApiError({ status: 403, message: 'This account has no Krishora role yet. Ask the office admin to set one.' })
  }
  return {
    access_token: body.access_token,
    refresh_token: body.refresh_token,
    expires_at: body.expires_at,
    user: { email: body.user.email, name: body.user.user_metadata?.name ?? body.user.email, role },
  }
}

let pendingRefresh = null

export function refreshSession() {
  if (!pendingRefresh) {
    pendingRefresh = renewSession().finally(() => { pendingRefresh = null })
  }
  return pendingRefresh
}

async function renewSession() {
  if (USE_MOCKS || !SUPABASE_URL || !SUPABASE_KEY) return null
  let current
  try { current = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null') } catch { return null }
  if (!current?.refresh_token) return null
  let response
  try {
    response = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: current.refresh_token }),
    })
  } catch {
    // A transient outage must not sign an offline operator out.
    return undefined
  }
  if (response.status >= 500 || response.status === 429) return undefined
  const body = await response.json().catch(() => ({}))
  try {
    const latest = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')
    if (latest?.refresh_token !== current.refresh_token) return undefined
  } catch { return null }
  if (!response.ok || !body.access_token) return null
  const role = normalizeRole(body.user?.app_metadata?.role)
  if (!role) return null
  const user = {
    email: body.user?.email ?? current.user.email,
    name: body.user?.user_metadata?.name ?? current.user.name,
    role,
  }
  user.initials = initialsOf(user.name)
  const next = { access_token: body.access_token, refresh_token: body.refresh_token, expires_at: body.expires_at, user }
  setAuthToken(next.access_token, true)
  persist(next)
  window.dispatchEvent(new CustomEvent('krishora:refresh', { detail: next }))
  return next
}

setAuthRefreshHandler(async () => (await refreshSession())?.access_token ?? null)

export async function signIn(email, password) {
  const session = USE_MOCKS ? await mockSignIn(email, password) : await supabaseSignIn(email, password)
  session.user.initials = initialsOf(session.user.name)
  setAuthToken(session.access_token)
  persist(session)
  return session
}

export function signOut() {
  let token = null
  try {
    token = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null')?.access_token ?? null
  } catch {
    // Unreadable session: nothing to revoke.
  }
  setAuthToken(null)
  persist(null)
  // Also end the session on the server so the token can't be reused. Best effort:
  // signing out must still work with no signal, so a failure here is ignored.
  if (!USE_MOCKS && SUPABASE_URL && SUPABASE_KEY && token) {
    fetch(`${SUPABASE_URL}/auth/v1/logout`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` },
      keepalive: true,
    }).catch(() => {})
  }
}
