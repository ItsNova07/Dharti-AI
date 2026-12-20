import clsx from 'clsx'
import { useRef, useState } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { Eye, EyeOff, LogIn } from 'lucide-react'
import FarmScene from './FarmScene.jsx'
import BrandMark from '../components/BrandMark.jsx'
import Button from '../components/Button.jsx'
import { FormField, TextInput } from '../components/Form.jsx'
import { USE_MOCKS } from '../services/api.js'
import { DEMO_ACCOUNTS, DEMO_PASSWORD, register, ROLES } from '../services/auth.js'
import { useAuth } from './AuthContext.jsx'

/** Only follow ?next= to pages inside this app that the role may open. */
function destinationFor(user, next) {
  const home = ROLES[user.role].home
  if (!next || !next.startsWith('/') || next.startsWith('//')) return home
  if (next === '/simulator' && home === '/admin') return next
  return next.startsWith(home) ? next : home
}

export default function LoginPage() {
  const { user, signIn } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const next = params.get('next')

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [registering, setRegistering] = useState(false)
  const [notice, setNotice] = useState('')
  const [shake, setShake] = useState(0)
  const submitRef = useRef(null)

  if (user) return <Navigate to={destinationFor(user, next)} replace />

  async function submit(e) {
    e.preventDefault()
    if (registering && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address.')
      return
    }
    if (!email.trim() || (!password && !(registering && USE_MOCKS))) {
      setError('Enter your email and password.')
      setShake((n) => n + 1)
      return
    }
    setBusy(true)
    setError(null)
    try {
      if (registering) {
        setNotice(await register(email, password))
        setRegistering(false)
        setPassword(USE_MOCKS ? DEMO_PASSWORD : '')
        setBusy(false)
        return
      }
      const session = await signIn(email, password)
      navigate(destinationFor(session.user, next), { replace: true })
    } catch (err) {
      setError(err.message)
      setShake((n) => n + 1)
      setBusy(false)
    }
  }

  const fillAccount = (account) => {
    setEmail(account.email)
    setPassword(DEMO_PASSWORD)
    setError(null)
    submitRef.current?.focus()
  }

  return (
    <div className="flex min-h-dvh flex-col bg-paper lg:flex-row lg:p-3">
      {/* The field: brand side */}
      <section className="relative isolate h-56 shrink-0 overflow-hidden bg-field-900 text-white sm:h-64 lg:h-auto lg:w-[52%] lg:rounded-[calc(var(--radius-panel)+6px)]">
        <img src={`${import.meta.env.BASE_URL}farmer-at-dawn.png`} alt="" fetchPriority="high" className="absolute inset-0 size-full object-cover object-center" />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgb(19_37_26/0.55)_0%,rgb(19_37_26/0)_45%,rgb(19_37_26/0.8)_100%)]" aria-hidden />
        <div className="relative flex h-full flex-col p-6 sm:p-8 lg:p-10">
          <BrandMark light />
          <FarmScene />
          <div className="mt-auto max-w-[30rem]">
            <p className="max-w-[11ch] text-[2rem] leading-[1.02] font-light tracking-[-0.04em] lg:max-w-none lg:text-[2.75rem] xl:text-[3.25rem]">
              Every tractor, every field, one desk.
            </p>
            <p className="mt-3 hidden max-w-[40ch] text-[1rem] leading-relaxed text-white/75 lg:block">
              Check what farmers asked for, approve the schedule and keep the dues straight, village by village.
            </p>
          </div>
        </div>
      </section>

      {/* The form */}
      <main className="login-fields flex flex-1 items-start justify-center px-5 pt-8 pb-12 sm:px-8 lg:items-center lg:py-12">
        <div className="w-full max-w-[24rem]">
          <h1 className="text-[2.25rem] leading-tight font-light tracking-[-0.035em]">{registering ? 'Create an account' : 'Sign in'}</h1>

          <form onSubmit={submit} noValidate className="mt-8 flex flex-col gap-4">
            <FormField label="Email">
              {(p) => (
                <TextInput
                  {...p}
                  type="email"
                  placeholder="example@gmail.com"
                  autoComplete="username"
                  inputMode="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value)
                    setError(null)
                  }}
                  error={error}
                />
              )}
            </FormField>
            {registering && USE_MOCKS ? <p className="text-sm text-ink-soft">Create a local office staff demo account using a sample email. Its shared password is {DEMO_PASSWORD}.</p> : <FormField label="Password">
              {(p) => (
                <div className="relative">
                  <TextInput
                    {...p}
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={registering ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value)
                      setError(null)
                    }}
                    error={error}
                    className="pr-12"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    className="absolute top-1/2 right-1.5 grid size-8 -translate-y-1/2 place-items-center rounded-full text-ink-soft hover:bg-inset hover:text-ink"
                  >
                    {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              )}
            </FormField>}

            {error ? (
              <p key={shake} className="animate-[shake_320ms_ease] text-[0.875rem] font-medium text-clay" role="alert">
                {error}
              </p>
            ) : null}

            {notice && <p role="status" className="rounded-2xl bg-field-100 p-3 text-sm text-field-900">{notice}{USE_MOCKS && ` ${DEMO_PASSWORD}`}</p>}
            <Button ref={submitRef} type="submit" size="lg" icon={LogIn} loading={busy} className="login-submit mt-2 w-full">
              {registering ? 'Create account' : 'Sign in'}
            </Button>
          </form>
          <button type="button" disabled={busy} className="mt-4 text-sm font-semibold text-field-600 hover:underline" onClick={() => {
            setRegistering(!registering)
            setPassword('')
            setShowPassword(false)
            setError(null)
            setNotice('')
          }}>{registering ? 'Back to sign in' : 'New user? Create an account'}</button>

          {USE_MOCKS && !registering ? (
            <section className="mt-10" aria-labelledby="demo-accounts">
              <h2 id="demo-accounts" className="text-[0.9375rem] font-semibold">Sample accounts</h2>
              <p className="mt-0.5 text-[0.8125rem] text-ink-soft">Pick one to fill the form. Each role sees different actions.</p>
              <ul className="mt-3 grid grid-cols-2 gap-2">
                {DEMO_ACCOUNTS.map((a) => (
                  <li key={a.email}>
                    <button
                      type="button"
                      onClick={() => fillAccount(a)}
                      className={clsx(
                        'press w-full rounded-2xl p-3 text-left ring-1 ring-inset',
                        email === a.email ? 'bg-field-100 ring-field-300' : 'bg-surface ring-line hover:ring-ink-faint/50',
                      )}
                    >
                      <span className="block text-[0.875rem] font-semibold">{a.name}</span>
                      <span className="block text-[0.75rem] text-ink-soft">{ROLES[a.role].label}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </main>
    </div>
  )
}
