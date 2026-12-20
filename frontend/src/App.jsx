import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import AdminLayout from './admin/AdminLayout.jsx'
import { RequireRole } from './auth/AuthContext.jsx'
import LoginPage from './auth/LoginPage.jsx'
import { Skeleton } from './components/ui.jsx'

// Each screen loads on demand so the operator phone app doesn't download admin charts.
const AccountsPage = lazy(() => import('./admin/AccountsPage.jsx'))
const FieldReportsPage = lazy(() => import('./admin/FieldReportsPage.jsx'))
const OverviewPage = lazy(() => import('./admin/OverviewPage.jsx'))
const BookingsPage = lazy(() => import('./admin/bookings/BookingsPage.jsx'))
const SchedulePage = lazy(() => import('./admin/schedule/SchedulePage.jsx'))
const JobsPage = lazy(() => import('./admin/jobs/JobsPage.jsx'))
const BillingPage = lazy(() => import('./admin/billing/BillingPage.jsx'))
const OperatorApp = lazy(() => import('./operator/OperatorApp.jsx'))
const SimulatorApp = lazy(() => import('./farmer-simulator/SimulatorApp.jsx'))

const page = (Component, section) => (
  <Suspense fallback={<Skeleton className="h-[60vh] rounded-[var(--radius-panel)]" />}>
    <div key={section} className="page-arrival">
      <Component />
    </div>
  </Suspense>
)

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/admin" replace />} />

      {/* Member 1: office staff */}
      <Route path="/login" element={<LoginPage />} />

      <Route
        path="/admin"
        element={
          <RequireRole roles={['staff', 'admin']}>
            <AdminLayout />
          </RequireRole>
        }
      >
        <Route path="accounts" element={page(AccountsPage, 'accounts')} />
        <Route index element={page(OverviewPage, 'overview')} />
        <Route path="bookings" element={page(BookingsPage, 'bookings')} />
        <Route path="bookings/:draftRef" element={page(BookingsPage, 'bookings')} />
        <Route path="schedule" element={page(SchedulePage, 'schedule')} />
        <Route path="jobs" element={page(JobsPage, 'jobs')} />
        <Route path="jobs/:jobId" element={page(JobsPage, 'jobs')} />
        <Route path="field-operations" element={page(FieldReportsPage, 'field-operations')} />
        <Route path="billing" element={page(BillingPage, 'billing')} />
      </Route>

      {/* Member 4: field operations. Replace these entry components; keep the paths.
          Simulated phone events access office records. */}
      <Route path="/operator/*" element={<RequireRole roles={['operator']}>{page(OperatorApp, 'operator')}</RequireRole>} />
      <Route path="/simulator/*" element={<RequireRole roles={['staff', 'admin']}>{page(SimulatorApp, 'simulator')}</RequireRole>} />

      <Route path="*" element={<Navigate to="/admin" replace />} />
    </Routes>
  )
}
