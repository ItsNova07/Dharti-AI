import { describe, expect, it } from 'vitest'
import { deferredMessage, distanceKm, farFieldKm } from './fieldDistance.js'

const rampur = { field_id: 'FL001', name: 'North field', lat: 26.87, lon: 80.96 }
const sitapur = { field_id: 'FL002', name: 'Canal field', lat: 26.9, lon: 80.99 }
const wrong = { field_id: 'FL9', name: 'Test plot', lat: 23, lon: 90 }
const farmers = [{ fields: [rampur] }, { fields: [sitapur] }, { fields: [wrong] }]
const REASON = 'capacity, route or time window'

describe('field distance', () => {
  it('measures straight-line km', () => {
    expect(distanceKm(rampur, rampur)).toBe(0)
    expect(distanceKm(rampur, wrong)).toBeGreaterThan(990)
    expect(distanceKm(rampur, wrong)).toBeLessThan(1020)
  })

  it('flags only locations far from every other field', () => {
    expect(farFieldKm(wrong, farmers, 'FL9')).toBeGreaterThan(900)
    expect(farFieldKm(rampur, farmers, 'FL001')).toBeNull()
    expect(farFieldKm({ lat: 26.8, lon: 80.9 }, farmers)).toBeNull()
  })

  it('stays quiet when there is nothing to compare', () => {
    expect(farFieldKm(wrong, [{ fields: [wrong] }], 'FL9')).toBeNull()
    expect(farFieldKm({ lat: null, lon: null }, farmers)).toBeNull()
    expect(farFieldKm(undefined, farmers)).toBeNull()
  })

  it('explains why a booking has no slot', () => {
    expect(deferredMessage(REASON, { field_id: 'FL9' }, farmers)).toMatch(/"Test plot" is about [\d,]+ km/)
    expect(deferredMessage(REASON, { field_id: 'FL001' }, farmers)).toMatch(/Try a later day/)
    expect(deferredMessage(REASON, { field_id: 'FL9' }, [])).toMatch(/Try a later day/)
    expect(deferredMessage('field has no map location', { field_id: 'FL9' }, farmers)).toBe('field has no map location')
  })
})
