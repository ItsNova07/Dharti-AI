import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatRupees } from '../services/format.js'

// Validated with dataviz/scripts/validate_palette.js on #ffffff (all checks pass).
export const SERIES = [
  { key: 'billed_paise', label: 'Billed', color: '#b58b1e' },
  { key: 'collected_paise', label: 'Collected', color: '#2f6f3e' },
]

const compact = (paise) => {
  const r = paise / 100
  if (r >= 100000) return `₹${(r / 100000).toFixed(r >= 1000000 ? 0 : 1)}L`
  if (r >= 1000) return `₹${Math.round(r / 1000)}k`
  return `₹${r}`
}

function ChartTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-2xl bg-surface px-3.5 py-2.5 text-[0.8125rem] shadow-[0_8px_24px_-8px_rgb(19_37_26/0.3)] ring-1 ring-line">
      <p className="mb-1 font-semibold">{label}</p>
      {SERIES.map((s) => {
        const item = payload.find((p) => p.dataKey === s.key)
        return (
          <p key={s.key} className="flex items-center justify-between gap-6">
            <span className="flex items-center gap-1.5 text-ink-soft">
              <span className="size-2 rounded-sm" style={{ background: s.color }} aria-hidden />
              {s.label}
            </span>
            <span className="tabular font-semibold text-ink">{formatRupees(item?.value ?? 0)}</span>
          </p>
        )
      })}
    </div>
  )
}

export default function MoneyChart({ series }) {
  const [asTable, setAsTable] = useState(false)
  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <ul className="flex gap-4 text-[0.8125rem] text-ink-soft" aria-label="Legend">
          {SERIES.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-[3px]" style={{ background: s.color }} aria-hidden />
              {s.label}
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => setAsTable((v) => !v)} className="text-[0.8125rem] font-semibold text-field-600 underline-offset-2 hover:underline">
          {asTable ? 'Show chart' : 'Show as table'}
        </button>
      </div>

      {asTable ? (
        <table className="w-full text-[0.875rem]">
          <thead>
            <tr className="text-left text-[0.75rem] text-ink-soft">
              <th className="py-1.5 font-medium">Period</th>
              {SERIES.map((s) => <th key={s.key} className="py-1.5 text-right font-medium">{s.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {series.map((row) => (
              <tr key={row.label} className="border-t border-line">
                <td className="py-2">{row.label}</td>
                {SERIES.map((s) => <td key={s.key} className="tabular py-2 text-right">{formatRupees(row[s.key])}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="h-60" role="img" aria-label="Billed and collected money per period">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={series} barGap={2} barCategoryGap="28%" margin={{ top: 4, right: 0, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke="#e7e9e0" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: '#5c6156', fontSize: 12 }} dy={6} />
              <YAxis tickFormatter={compact} tickLine={false} axisLine={false} width={48} tick={{ fill: '#8b9084', fontSize: 12 }} />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: '#f0f2ea' }} />
              {SERIES.map((s) => (
                <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color} radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  )
}
