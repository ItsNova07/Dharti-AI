import BrandMark from '../components/BrandMark.jsx'
import { useAuth } from '../auth/AuthContext.jsx'

// Placeholder owned by Member 4 (field operations).
// Replace this component with the operator PWA; keep the /operator route in App.jsx.
// Reuse src/services/api.js for requests and src/components/ for shared controls.
export default function OperatorApp() {
  const { user, signOut } = useAuth()
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">
      <BrandMark />
      <h1 className="text-[2rem] leading-tight font-light tracking-[-0.03em]">Operator app</h1>
      <p className="text-ink-soft">The operator&apos;s job list, offline recording and sync will live here. This screen is being built by the field operations team.</p>
      <p className="text-[0.875rem] text-ink-soft">Signed in as {user?.name}.</p>
      <button type="button" onClick={signOut} className="w-fit font-semibold text-field-600 underline-offset-2 hover:underline">
        Sign out
      </button>
    </main>
  )
}
