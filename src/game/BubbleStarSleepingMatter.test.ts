// @vitest-environment node

import Matter from 'matter-js'
import { describe, expect, it } from 'vitest'
import { BubbleStarEngine } from './BubbleStarEngine'
import { BASE_GRAVITY } from './tiltGravity'

const { Bodies, Composite, Engine, Sleeping, World } = Matter
const PHYSICS_STEP_MS = 1000 / 60
const HOST_FRAMES_TO_SETTLE = 360
const TILT_RADIANS = 15 * Math.PI / 180
const TIER_ONE_RADIUS = 24

const material = {
  density: 0.0016,
  friction: 0.24,
  frictionAir: 0.008,
  restitution: 0.12,
}

const createSleepingStack = (mirrored = false) => {
  const engine = Engine.create()
  engine.positionIterations = 8
  engine.enableSleeping = true
  const floor = Bodies.rectangle(210, 652, 420, 24, { isStatic: true })
  const leftWall = Bodies.rectangle(-12, 320, 24, 1280, { isStatic: true })
  const rightWall = Bodies.rectangle(432, 320, 24, 1280, { isStatic: true })
  World.add(engine.world, mirrored
    ? [floor, rightWall, leftWall]
    : [floor, leftWall, rightWall])
  const bodies = Array.from({ length: 60 }, (_, index) => {
    const row = Math.floor(index / 6)
    const column = index % 6
    return Bodies.circle(
      mirrored ? 365 - column * 62 : 55 + column * 62,
      604 - row * 48,
      TIER_ONE_RADIUS,
      material,
    )
  })
  World.add(engine.world, bodies)
  return { engine, bodies }
}

const settle = (engine: Matter.Engine) => {
  for (let hostFrame = 0; hostFrame < HOST_FRAMES_TO_SETTLE; hostFrame += 1) {
    Engine.update(engine, PHYSICS_STEP_MS)
    Engine.update(engine, PHYSICS_STEP_MS)
  }
}

const centroid = (bodies: readonly Matter.Body[]) =>
  bodies.reduce((sum, body) => sum + body.position.x, 0) / bodies.length

const maximumNominalOverlap = (bodies: readonly Matter.Body[]) => {
  let maximum = 0
  for (let first = 0; first < bodies.length; first += 1) {
    for (let second = first + 1; second < bodies.length; second += 1) {
      const dx = bodies[first].position.x - bodies[second].position.x
      const dy = bodies[first].position.y - bodies[second].position.y
      maximum = Math.max(maximum, TIER_ONE_RADIUS * 2 - Math.hypot(dx, dy))
    }
  }
  return maximum
}

const tiltedCentroidDisplacement = (angle: number) => {
  const { engine, bodies } = createSleepingStack(angle > 0)
  settle(engine)
  const before = centroid(bodies)
  for (const body of bodies) Sleeping.set(body, false)
  engine.gravity.x = BASE_GRAVITY * Math.sin(angle)
  engine.gravity.y = BASE_GRAVITY * Math.cos(angle)
  for (let hostFrame = 0; hostFrame < 180; hostFrame += 1) {
    Engine.update(engine, PHYSICS_STEP_MS)
    Engine.update(engine, PHYSICS_STEP_MS)
  }
  return centroid(bodies) - before
}

describe('BubbleStarEngine sleeping with real Matter bodies', () => {
  it('keeps a dropped star vertical until first contact, then lets tilt move it', () => {
    const bubbleEngine = new BubbleStarEngine({
      onScore: () => undefined,
      onNextStar: () => undefined,
      onGameOver: () => undefined,
      onSound: () => undefined,
    })
    bubbleEngine.start(0)
    expect(bubbleEngine.setGravityTilt(TILT_RADIANS, 0)).toBe(true)
    bubbleEngine.step(1_000)
    expect(bubbleEngine.dropAt(210, 1_000)).toBe(true)

    const matterEngine = (bubbleEngine as unknown as { engine: Matter.Engine }).engine
    const star = Composite.allBodies(matterEngine.world).find(body => (
      (body.plugin as { game?: { kind?: string } }).game?.kind === 'star'
    ))
    expect(star).toBeDefined()

    for (let frame = 1; frame <= 30; frame += 1) {
      bubbleEngine.step(1_000 + frame * PHYSICS_STEP_MS)
    }
    expect(star!.position.x).toBeCloseTo(210, 6)

    for (let frame = 31; frame <= 150; frame += 1) {
      bubbleEngine.step(1_000 + frame * PHYSICS_STEP_MS)
    }
    expect(star!.position.x).toBeGreaterThan(215)
    bubbleEngine.destroy()
  })

  it('wakes a sleeping star only when the accepted tilt state changes', () => {
    const bubbleEngine = new BubbleStarEngine({
      onScore: () => undefined,
      onNextStar: () => undefined,
      onGameOver: () => undefined,
      onSound: () => undefined,
    })
    bubbleEngine.start(0)
    expect(bubbleEngine.dropAt(210, 1_000)).toBe(true)
    const matterEngine = (bubbleEngine as unknown as { engine: Matter.Engine }).engine
    const star = Composite.allBodies(matterEngine.world).find(body => (
      (body.plugin as { game?: { kind?: string } }).game?.kind === 'star'
    ))
    expect(star).toBeDefined()

    Sleeping.set(star!, true)
    expect(star!.isSleeping).toBe(true)
    expect(bubbleEngine.setGravityTilt(TILT_RADIANS, 1_001)).toBe(true)
    expect(star!.isSleeping).toBe(false)

    Sleeping.set(star!, true)
    expect(bubbleEngine.setGravityTilt(TILT_RADIANS, 1_002)).toBe(true)
    expect(star!.isSleeping).toBe(true)

    bubbleEngine.resetGravityTilt()
    expect(star!.isSleeping).toBe(false)
    bubbleEngine.destroy()
  })

  it('lets a 60-star stack sleep while keeping state finite and overlap at most two pixels', () => {
    const { engine, bodies } = createSleepingStack()

    settle(engine)

    for (const body of bodies) {
      expect(Number.isFinite(body.position.x)).toBe(true)
      expect(Number.isFinite(body.position.y)).toBe(true)
      expect(Number.isFinite(body.velocity.x)).toBe(true)
      expect(Number.isFinite(body.velocity.y)).toBe(true)
    }
    expect(bodies.some(body => body.isSleeping)).toBe(true)
    expect(maximumNominalOverlap(bodies)).toBeLessThanOrEqual(2)
  })

  it('moves a stabilized awakened stack left and right with symmetric centroid signs', () => {
    const left = tiltedCentroidDisplacement(-TILT_RADIANS)
    const right = tiltedCentroidDisplacement(TILT_RADIANS)

    expect(left).toBeLessThan(0)
    expect(right).toBeGreaterThan(0)
    expect(Math.abs(Math.abs(left) - Math.abs(right))).toBeLessThan(3)
  })
})
