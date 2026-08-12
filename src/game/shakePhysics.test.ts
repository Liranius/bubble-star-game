import Matter from 'matter-js'
import { describe, expect, it } from 'vitest'
import { applyShakeForce, getShakeDensityMultiplier } from './shakePhysics'

const { Bodies, Engine, World } = Matter

const createWorld = (bodyCount: number): {
  engine: Matter.Engine
  bodies: Matter.Body[]
} => {
  const engine = Engine.create()
  engine.gravity.y = 1.05
  const bodies = Array.from({ length: bodyCount }, (_, index) =>
    Bodies.circle(90 + (index % 5) * 60, 160 + Math.floor(index / 5) * 56, 24, {
      density: 0.0016,
      friction: 0.24,
      frictionAir: 0.008,
      restitution: 0.12,
    }),
  )
  World.add(engine.world, [
    Bodies.rectangle(210, 652, 420, 24, { isStatic: true }),
    Bodies.rectangle(-12, 320, 24, 1_280, { isStatic: true }),
    Bodies.rectangle(432, 320, 24, 1_280, { isStatic: true }),
    ...bodies,
  ])
  for (let frame = 0; frame < 180; frame += 1) Engine.update(engine, 1_000 / 60)
  return { engine, bodies }
}

describe('shake physics', () => {
  it.each([
    [1, 6],
    [2, 5],
    [3, 10 / 3],
    [10, 1],
    [20, 1],
  ])('uses a controlled density multiplier for %s stars', (count, expected) => {
    expect(getShakeDensityMultiplier(count)).toBeCloseTo(expected)
  })

  it('moves a sparse board visibly with a real Matter world', () => {
    const { engine, bodies } = createWorld(1)
    const [singleBody] = bodies
    const startX = singleBody.position.x

    expect(applyShakeForce(bodies, 1, 0.9)).toBe(true)
    for (let frame = 0; frame < 30; frame += 1) Engine.update(engine, 1_000 / 60)

    expect(singleBody.position.x - startX).toBeGreaterThanOrEqual(3)
  })

  it('keeps a dense board finite and contained after rearrangement', () => {
    const { engine, bodies } = createWorld(10)

    expect(applyShakeForce(bodies, 1, 0.9)).toBe(true)
    for (let frame = 0; frame < 30; frame += 1) Engine.update(engine, 1_000 / 60)

    for (const body of bodies) {
      expect(Number.isFinite(body.position.x)).toBe(true)
      expect(Number.isFinite(body.position.y)).toBe(true)
      expect(Number.isFinite(body.velocity.x)).toBe(true)
      expect(body.position.x).toBeGreaterThanOrEqual(24)
      expect(body.position.x).toBeLessThanOrEqual(396)
    }
  })

  it('reports that an empty board was not rearranged', () => {
    expect(applyShakeForce([], 1, 1)).toBe(false)
  })
})
