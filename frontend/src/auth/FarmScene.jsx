export default function FarmScene() {
  return (
    <div className="tractor-border" aria-hidden="true">
      {['bottom', 'right', 'top', 'left'].map((edge) => (<svg key={edge} viewBox="-4 -3 46 29.5" className={`border-truck truck-${edge}`}>
        <g stroke="#c5c5a9" strokeWidth=".95" fill="#283e32" strokeLinejoin="round">
          <path d="M-2 16l3-5 11-1 7 7h4v-7l14 1 2 5v5H-1z M2 10l1-11h13l4 13-4 3-5-5z M0-1h18v2H0z" />
          <path d="M29 10V4h2v6m3 3v4m3-4v4M6 2v7m7-6 2 6" fill="none" />
          {[[6, 18, 8], [35, 21, 5]].map(([x, y, radius]) => (
            <g key={x} transform={`translate(${x} ${y})`}>
              <g className="tractor-wheel" style={{ animationDuration: `${radius * 0.16}s` }}>
                <circle r={radius} />
                <circle r={radius - 1.4} strokeDasharray="1 2" />
                {[0, 120, 240].map((angle) => (
                  <path key={angle} d={`M0 0v-${radius * 0.66}`} transform={`rotate(${angle})`} />
                ))}
                <circle r={radius * 0.18} />
              </g>
            </g>
          ))}
        </g>
      </svg>))}
    </div>
  )
}
