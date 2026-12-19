import { Link } from 'react-router-dom'
import BrandMark from '../components/BrandMark.jsx'

// Placeholder owned by Member 4 (field operations).
// Replace this component with the farmer phone simulator (missed calls, Hindi SMS,
// voice notes); keep the /simulator route in App.jsx.
export default function SimulatorApp() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">
      <BrandMark />
      <h1 className="text-[2rem] leading-tight font-light tracking-[-0.03em]">Farmer phone simulator</h1>
      <p className="text-ink-soft">Simulated missed calls, voice notes and Hindi SMS will live here. This screen is being built by the field operations team.</p>
      <Link to="/admin" className="font-semibold text-field-600 underline-offset-2 hover:underline">Back to the office</Link>
    </main>
  )
}
