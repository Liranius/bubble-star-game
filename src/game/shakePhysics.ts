import Matter from 'matter-js'
import type { ShakeDirection } from './shakeDetection'

const { Body } = Matter
const HORIZONTAL_FORCE = 0.0008
const UPWARD_FORCE = 0.00018

export const getShakeDensityMultiplier = (activeStarCount: number): number => {
  if (activeStarCount <= 0) return 1
  return Math.min(6, Math.max(1, 10 / activeStarCount))
}

export const applyShakeForce = (
  bodies: readonly Matter.Body[],
  direction: ShakeDirection,
  strength: number,
): boolean => {
  if (bodies.length === 0) return false
  const safeStrength = Math.min(1.5, Math.max(0.9, strength))
  const densityMultiplier = getShakeDensityMultiplier(bodies.length)
  for (const body of bodies) {
    Body.applyForce(body, body.position, {
      x: direction * body.mass * HORIZONTAL_FORCE * safeStrength * densityMultiplier,
      y: -body.mass * UPWARD_FORCE * safeStrength * densityMultiplier,
    })
  }
  return true
}
