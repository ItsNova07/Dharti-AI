export function estimateAcres(points) {
  if (points.length < 3) return null
  const rad = Math.PI / 180, radius = 6371000
  const lat = points.reduce((sum, p) => sum + p.lat, 0) / points.length * rad
  const xy = points.map(p => [p.lon * rad * radius * Math.cos(lat), p.lat * rad * radius])
  const area = Math.abs(xy.reduce((sum, [x,y], i) => {
    const [nx,ny] = xy[(i + 1) % xy.length]
    return sum + x * ny - nx * y
  }, 0)) / 2
  return area / 4046.8564224
}

