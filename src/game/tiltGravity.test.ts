import { describe, expect, it } from 'vitest'
import {
  BASE_GRAVITY,
  TILT_MAX_RADIANS,
  TILT_SMOOTHING_MS,
  TILT_STALE_MS,
  TiltGravityController,
  mapGravitySampleToTilt,
} from './tiltGravity'

const radians = (degrees: number) => degrees * Math.PI / 180
const gravitySample = (degrees: number) => ({
  x: Math.sin(radians(degrees)) * 9.80665,
  y: Math.cos(radians(degrees)) * 9.80665,
  z: 0,
})

describe('mapGravitySampleToTilt', () => {
  it.each([
    [0, 0],
    [5, 0],
    [-5, 0],
    [17.5, 15],
    [-17.5, -15],
    [30, 30],
    [-30, -30],
    [45, 30],
    [-45, -30],
  ])('maps %s° to an effective %s°', (input, expected) => {
    expect(mapGravitySampleToTilt(gravitySample(input)))
      .toBeCloseTo(radians(expected), 6)
  })

  it('supports an explicit host x-axis direction adapter', () => {
    expect(mapGravitySampleToTilt(gravitySample(30), -1))
      .toBeCloseTo(-TILT_MAX_RADIANS, 6)
  })

  it.each([
    [{ x: null, y: 1, z: 0 }],
    [{ x: 0, y: Number.NaN, z: 0 }],
    [{ x: 0, y: 1, z: undefined }],
    [{ x: 0, y: -1, z: 0 }],
    [{ x: 0.01, y: 0.01, z: 9.8 }],
  ])('rejects unreliable sample %#', sample => {
    expect(mapGravitySampleToTilt(sample)).toBeNull()
  })

  it('keeps the declared base gravity unchanged', () => {
    expect(BASE_GRAVITY).toBe(1.05)
  })
})

const expectMagnitude = (vector: { x: number; y: number }) => {
  expect(Math.hypot(vector.x, vector.y)).toBeCloseTo(BASE_GRAVITY, 8)
}

describe('TiltGravityController', () => {
  it('smooths by elapsed time and preserves gravity magnitude', () => {
    const controller = new TiltGravityController()
    controller.advance(0)
    expect(controller.setTarget(TILT_MAX_RADIANS, 0)).toBe(true)
    const afterOneTimeConstant = controller.advance(TILT_SMOOTHING_MS)
    const expectedAngle = TILT_MAX_RADIANS * (1 - Math.exp(-1))
    expect(afterOneTimeConstant.x).toBeCloseTo(BASE_GRAVITY * Math.sin(expectedAngle), 8)
    expect(afterOneTimeConstant.y).toBeCloseTo(BASE_GRAVITY * Math.cos(expectedAngle), 8)
    expectMagnitude(afterOneTimeConstant)
  })

  it('produces nearly equal results for different frame intervals', () => {
    const run = (steps: readonly number[]) => {
      const controller = new TiltGravityController()
      controller.advance(0)
      controller.setTarget(TILT_MAX_RADIANS, 0)
      let result = controller.advance(0)
      for (const at of steps) result = controller.advance(at)
      return result
    }
    expect(run([30, 60, 90, 120]).x).toBeCloseTo(run([120]).x, 8)
  })

  it('smoothly returns upright after exactly 500ms without a valid target', () => {
    const controller = new TiltGravityController()
    controller.advance(0)
    controller.setTarget(TILT_MAX_RADIANS, 0)
    const tilted = controller.advance(499)
    const returning = controller.advance(TILT_STALE_MS + TILT_SMOOTHING_MS)
    expect(tilted.x).toBeGreaterThan(0)
    expect(returning.x).toBeGreaterThanOrEqual(0)
    expect(returning.x).toBeLessThan(tilted.x)
    expectMagnitude(returning)
  })

  it('ignores invalid targets without refreshing the 500ms deadline', () => {
    const controller = new TiltGravityController()
    controller.advance(0)
    controller.setTarget(TILT_MAX_RADIANS, 0)
    expect(controller.setTarget(Number.NaN, 490)).toBe(false)
    const beforeReturn = controller.advance(499)
    const afterReturn = controller.advance(620)
    expect(afterReturn.x).toBeLessThan(beforeReturn.x)
  })

  it('resets immediately to upright and resets on timestamp regression', () => {
    const controller = new TiltGravityController()
    controller.advance(100)
    controller.setTarget(TILT_MAX_RADIANS, 100)
    controller.advance(220)
    expect(controller.reset()).toEqual({ x: 0, y: BASE_GRAVITY })
    controller.advance(300)
    controller.setTarget(TILT_MAX_RADIANS, 300)
    expect(controller.advance(200)).toEqual({ x: 0, y: BASE_GRAVITY })
  })
})
