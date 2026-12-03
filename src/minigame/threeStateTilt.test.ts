import { describe, expect, it } from 'vitest'
import { GravityAngleFilter, ThreeStateTiltMapper } from '../game/threeStateTilt'

const radians = (degrees: number) => (degrees * Math.PI) / 180

describe('ThreeStateTiltMapper', () => {
  it.each([
    [-12, 'left', -15, true],
    [-11.999, 'upright', 0, false],
    [11.999, 'upright', 0, false],
    [12, 'right', 15, true],
  ] as const)('maps %s° to %s at a fixed %s° target', (input, state, target, changed) => {
    const mapper = new ThreeStateTiltMapper()
    expect(mapper.pushAngle(radians(input))).toEqual({
      angle: radians(target),
      state,
      changed,
    })
  })

  it('returns to upright at inclusive ±8° and holds between 8° and 12°', () => {
    const mapper = new ThreeStateTiltMapper()
    expect(mapper.pushAngle(radians(-13)).state).toBe('left')
    expect(mapper.pushAngle(radians(-8.001))).toMatchObject({ state: 'left', changed: false })
    expect(mapper.pushAngle(radians(-8))).toMatchObject({ state: 'upright', changed: true })
    expect(mapper.pushAngle(radians(13))).toMatchObject({ state: 'right', changed: true })
    expect(mapper.pushAngle(radians(8.001))).toMatchObject({ state: 'right', changed: false })
    expect(mapper.pushAngle(radians(8))).toMatchObject({ state: 'upright', changed: true })
  })

  it('switches directly to the opposite side and ignores invalid angles', () => {
    const mapper = new ThreeStateTiltMapper()
    expect(mapper.pushAngle(radians(-13)).angle).toBe(-radians(15))
    expect(mapper.pushAngle(radians(13))).toEqual({
      angle: radians(15),
      state: 'right',
      changed: true,
    })
    expect(mapper.pushAngle(Number.NaN)).toMatchObject({ state: 'right', changed: false })
  })
})

describe('GravityAngleFilter', () => {
  const gravity = (degrees: number) => ({
    x: Math.sin(radians(degrees)),
    y: Math.cos(radians(degrees)),
    z: 0,
  })

  it('uses the first valid gravity vector directly', () => {
    const filter = new GravityAngleFilter()
    expect(filter.push(gravity(-6), 100)).toBeCloseTo(radians(-6), 10)
  })

  it('applies the 120ms elapsed-time response to later vectors', () => {
    const filter = new GravityAngleFilter()
    filter.push(gravity(6), 0)
    const alpha = 1 - Math.exp(-1)
    const expectedX = gravity(6).x + (gravity(0).x - gravity(6).x) * alpha
    const expectedY = gravity(6).y + (gravity(0).y - gravity(6).y) * alpha
    expect(filter.push(gravity(0), 120)).toBeCloseTo(Math.atan2(expectedX, expectedY), 10)
  })

  it('rejects non-finite and near-zero vectors without moving filter time', () => {
    const filter = new GravityAngleFilter()
    expect(filter.push({ x: 0, y: 0, z: 0 }, 0)).toBeNull()
    expect(filter.push({ x: 5e-7, y: 0, z: 0 }, 5)).toBeNull()
    expect(filter.push({ x: Number.NaN, y: 1, z: 0 }, 10)).toBeNull()
    expect(filter.push(gravity(6), 20)).toBeCloseTo(radians(6), 10)
  })

  it('returns upright and forgets prior tilt when gravity is perpendicular to the screen', () => {
    const filter = new GravityAngleFilter()
    filter.push(gravity(20), 0)

    expect(filter.push({ x: 0.002, y: -0.003, z: 1 }, 120)).toBe(0)
    expect(filter.push(gravity(-6), 240)).toBeCloseTo(radians(-6), 10)
  })

  it('reinitializes from a valid sample after timestamp regression or reset', () => {
    const filter = new GravityAngleFilter()
    filter.push(gravity(6), 100)
    expect(filter.push(gravity(-6), 90)).toBeCloseTo(radians(-6), 10)
    filter.reset()
    expect(filter.push(gravity(4), 200)).toBeCloseTo(radians(4), 10)
  })
})
