# Krishora frontend

One React + Vite app for all three groups: office staff (`/admin`, Member 1), operators (`/operator`, Member 4) and the farmer phone simulator (`/simulator`, Member 4).

```powershell
npm ci
Copy-Item .env.example .env.local
npm run dev      # http://localhost:5173
npm run build
npm test         # Vitest
```

## Sample data until the backend is up

`VITE_USE_MOCKS=true` answers every API call from `src/services/mock/` with synthetic records that follow the README demo (Ramesh's draft, T-01 conflict, partial payments). Set it to `false` and point `VITE_API_BASE_URL` at FastAPI to use the real backend. No component changes are needed.

## Signing in

Staff and admins can open the office pages. Operators and admins can open `/operator`. Farmers never sign in.

With sample data on, the login page lists three sample accounts (password `krishora-demo`). Staff can verify bookings and ask for slots; only admins approve slots and change queue order. With sample data off, sign-in goes to Supabase Auth, and each user's role must be set in `app_metadata.role` (`staff`, `admin` or `operator`) by the backend. The backend must enforce the same permissions; the frontend only hides buttons.

## Where things live

| Path | What it is |
| --- | --- |
| `src/services/auth.js`, `src/auth/` | Sign-in, session, roles and permissions, login page. |
| `src/services/api.js` | The only place that calls FastAPI. Base URL, auth header, `ApiError` (422 field errors, 409 conflicts). |
| `src/services/format.js` | Paise → ₹, IST dates, minutes. |
| `src/services/catalog.js` | Labels and colours for API codes (statuses, services). |
| `src/components/` | Shared controls: `Button`, `Form`, `StatusBadge`, `Drawer`, `Toast`, `FieldMap`, `ui.jsx`. Agree changes with Member 4. |
| `src/admin/` | Office screens: requests, schedule, jobs, billing, overview. |
| `src/operator/`, `src/farmer-simulator/` | Member 4's entry components (placeholders for now). |

Design tokens (colours, radii, fonts) are in `src/index.css` under `@theme`. Use them via Tailwind classes such as `bg-field-900`, `text-ink-soft` and `bg-lime`.

Existing manager and owner claims map to admin in the frontend. Bearer tokens keep their server-issued roles. Update backend role checks and database policies to accept admin before assigning the new role.
