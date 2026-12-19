import { describe, expect, it } from 'vitest'
import { estimateAcres } from './fieldArea.js'

describe('field area estimate', () => {
  it('requires three boundary points', () => {
    expect(estimateAcres([{ lat: 26, lon: 81 }])).toBeNull()
  })
  it('estimates a small parcel from its boundary', () => {
    const area = estimateAcres([
      { lat: 26, lon: 81 }, { lat: 26, lon: 81.001 },
      { lat: 26.001, lon: 81.001 }, { lat: 26.001, lon: 81 }
    ])
    expect(area).toBeGreaterThan(2.5)
    expect(area).toBeLessThan(3)
  })
})
