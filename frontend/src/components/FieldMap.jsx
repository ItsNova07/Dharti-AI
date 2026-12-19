import clsx from 'clsx'
import { memo, useMemo } from 'react'

// An abstract aerial view: field parcels in shifting greens, crop rows, and
// soil-moisture contour rings around a pivot. Deterministic from `seed`, so the
// same booking always draws the same field.

function rng(seed) {
  let s = seed >>> 0 || 1
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
}

const PARCEL_TONES = ['#2b4a2e', '#24412a', '#335234', '#1f3a24', '#3a5a36', '#2e4c2c']

function contourPath(cx, cy, r, wobble, phase) {
  const pts = []
  const steps = 72
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2
    const rr = r * (1 + wobble[0] * Math.sin(3 * a + phase) + wobble[1] * Math.sin(5 * a + phase * 1.7) + wobble[2] * Math.cos(2 * a - phase))
    pts.push(`${(cx + rr * Math.cos(a)).toFixed(1)},${(cy + rr * Math.sin(a) * 0.82).toFixed(1)}`)
  }
  return `M${pts.join('L')}Z`
}

function FieldMap({ seed = 7, rings = 9, className, pivot = { x: 0.68, y: 0.5 } }) {
  const shapes = useMemo(() => {
    const rand = rng(seed)
    const W = 800
    const H = 480
    // Parcels: a skewed grid, each cell a slightly different green.
    const parcels = []
    const cols = 4
    const rows = 3
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        const x0 = (c / cols) * W + (rand() - 0.5) * 30
        const y0 = (r / rows) * H + (rand() - 0.5) * 24
        const w = W / cols + 40
        const h = H / rows + 30
        const skew = (rand() - 0.5) * 40
        parcels.push({
          d: `M${x0},${y0} L${x0 + w},${y0 + skew * 0.3} L${x0 + w + skew},${y0 + h} L${x0 + skew * 0.4},${y0 + h + skew * 0.2}Z`,
          fill: PARCEL_TONES[Math.floor(rand() * PARCEL_TONES.length)],
          rows: rand() > 0.35,
          angle: Math.round((rand() - 0.5) * 50),
        })
      }
    }
    const cx = pivot.x * W
    const cy = pivot.y * H
    const wobble = [0.05 + rand() * 0.05, 0.03 + rand() * 0.03, 0.04 + rand() * 0.04]
    const phase = rand() * Math.PI * 2
    const contours = Array.from({ length: rings }, (_, i) => contourPath(cx, cy, 18 + i * 26, wobble, phase + i * 0.09))
    return { parcels, contours, cx, cy, W, H }
  }, [seed, rings, pivot.x, pivot.y])

  const patternId = `rows-${seed}`
  return (
    <svg
      viewBox={`0 0 ${shapes.W} ${shapes.H}`}
      preserveAspectRatio="xMidYMid slice"
      className={clsx('absolute inset-0 h-full w-full', className)}
      aria-hidden
    >
      <defs>
        {shapes.parcels.map((p, i) =>
          p.rows ? (
            <pattern key={i} id={`${patternId}-${i}`} width="9" height="9" patternUnits="userSpaceOnUse" patternTransform={`rotate(${p.angle})`}>
              <line x1="0" y1="0" x2="0" y2="9" stroke="#ffffff" strokeOpacity="0.06" strokeWidth="2" />
            </pattern>
          ) : null,
        )}
      </defs>
      <rect width={shapes.W} height={shapes.H} fill="#1f3a24" />
      {shapes.parcels.map((p, i) => (
        <g key={i}>
          <path d={p.d} fill={p.fill} stroke="#13251a" strokeOpacity="0.55" strokeWidth="2" />
          {p.rows ? (
            <path d={p.d} fill={`url(#${patternId}-${i})`} />
          ) : null}
        </g>
      ))}
      <g fill="none" stroke="#f4f8e8" strokeLinejoin="round">
        {shapes.contours.map((d, i) => (
          <path key={i} d={d} strokeOpacity={0.5 - i * 0.04} strokeWidth={i === 0 ? 1.4 : 1} />
        ))}
      </g>
      <circle cx={shapes.cx} cy={shapes.cy} r="7" fill="#f4f8e8" fillOpacity="0.85" />
      <circle cx={shapes.cx} cy={shapes.cy} r="2.6" fill="#1f3a24" />
    </svg>
  )
}

export default memo(FieldMap)
