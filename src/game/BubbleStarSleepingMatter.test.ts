// @vitest-environment node

import Matter from 'matter-js'
import { describe, expect, it } from 'vitest'
import { BubbleStarEngine } from './BubbleStarEngine'
import type { StarKind } from './starConfig'
import { BASE_GRAVITY } from './tiltGravity'

const { Bodies, Composite, Engine, Events, Sleeping, World } = Matter
const PHYSICS_STEP_MS = 1000 / 60
const HOST_FRAMES_TO_SETTLE = 360
const TILT_RADIANS = (15 * Math.PI) / 180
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
  World.add(engine.world, mirrored ? [floor, rightWall, leftWall] : [floor, leftWall, rightWall])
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

const productionMatterEngine = (bubbleEngine: BubbleStarEngine): Matter.Engine =>
  (bubbleEngine as unknown as { engine: Matter.Engine }).engine

const productionSpawn = (bubbleEngine: BubbleStarEngine) =>
  (
    bubbleEngine as unknown as {
      spawnStar(star: StarKind, x: number, y: number, bornAt: number): Matter.Body
    }
  ).spawnStar.bind(bubbleEngine)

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

const tiltedProductionStack = (angle: number) => {
  const bubbleEngine = new BubbleStarEngine({
    onScore: () => undefined,
    onNextStar: () => undefined,
    onGameOver: () => undefined,
    onSound: () => undefined,
  })
  bubbleEngine.start(0)
  const matterEngine = (bubbleEngine as unknown as { engine: Matter.Engine }).engine
  Events.off(matterEngine, 'collisionStart')
  const spawnStar = (
    bubbleEngine as unknown as {
      spawnStar(
        star: { color: 'coral'; tier: 1 },
        x: number,
        y: number,
        bornAt: number,
      ): Matter.Body
    }
  ).spawnStar.bind(bubbleEngine)
  const mirrored = angle > 0
  const bodies = Array.from({ length: 60 }, (_, index) => {
    const row = Math.floor(index / 6)
    const column = index % 6
    return spawnStar(
      { color: 'coral', tier: 1 },
      mirrored ? 365 - column * 62 : 55 + column * 62,
      604 - row * 48,
      0,
    )
  })
  settle(matterEngine)
  const before = centroid(bodies)
  bubbleEngine.setGravityTilt(angle, 0)
  for (let hostFrame = 1; hostFrame <= 180; hostFrame += 1) {
    bubbleEngine.step(hostFrame * PHYSICS_STEP_MS * 2)
  }
  const result = {
    displacement: centroid(bodies) - before,
    awake: bodies.filter((body) => !body.isSleeping).length,
    overlap: maximumNominalOverlap(bodies),
  }
  bubbleEngine.destroy()
  return result
}

describe('BubbleStarEngine sleeping with real Matter bodies', () => {
  it.each([82, 160])(
    'drops a sleeping successor when another drop after %i frames rolls its support away',
    (delay) => {
      const scores: number[] = []
      const game = new BubbleStarEngine({
        onScore: (delta) => scores.push(delta),
        onNextStar: () => undefined,
        onGameOver: () => undefined,
        onSound: () => undefined,
      })
      let frame = 0
      const now = () => frame * PHYSICS_STEP_MS + 0.0001
      const advance = (steps: number) => {
        for (let i = 0; i < steps; i++) {
          frame++
          game.step(now())
        }
      }
      const drop = (star: StarKind, x: number) => {
        Object.assign(game, { currentStar: star })
        expect(game.dropAt(x, now())).toBe(true)
      }
      game.start(now())
      drop({ color: 'mint', tier: 3 }, 210)
      advance(100)
      drop({ color: 'sky', tier: 1 }, 210)
      advance(100)
      drop({ color: 'sky', tier: 1 }, 205)
      // The next drop starts either before the board settles or after it has gone idle.
      advance(delay)
      drop({ color: 'coral', tier: 3 }, 107)
      advance(55)
      const blue = () => game.getSnapshot(now()).stars.find((s) => s.star.color === 'sky')!
      expect(blue()).toMatchObject({ sleeping: true, star: { tier: 2 } })
      expect(blue().y).toBeLessThan(500)
      advance(90)
      expect(blue().y).toBeGreaterThan(540)
      advance(300)
      expect(blue().sleeping).toBe(true)
      expect(blue().y).toBeCloseTo(602, 0)
      expect(scores).toEqual([10])
      game.destroy()
    },
  )

  it('wakes an upper sleeping star when a collision removes its supports', () => {
    const bubbleEngine = new BubbleStarEngine({
      onScore: () => undefined,
      onNextStar: () => undefined,
      onGameOver: () => undefined,
      onSound: () => undefined,
    })
    bubbleEngine.start(0)
    const matterEngine = productionMatterEngine(bubbleEngine)
    const spawn = productionSpawn(bubbleEngine)
    const firstSupport = spawn({ color: 'coral', tier: 3 }, 162, 586, 0)
    const secondSupport = spawn({ color: 'coral', tier: 3 }, 258, 586, 0)
    const upper = spawn({ color: 'sky', tier: 1 }, 210, 524.5, 0)
    Sleeping.set(upper, true)
    const beforeY = upper.position.y

    Events.trigger(matterEngine, 'collisionStart', {
      pairs: [{ bodyA: firstSupport, bodyB: secondSupport }],
    } as unknown as Matter.IEventCollision<Matter.Engine>)

    expect(upper.isSleeping).toBe(false)
    for (let frame = 1; frame <= 30; frame += 1) {
      bubbleEngine.step(frame * PHYSICS_STEP_MS)
    }
    expect(upper.position.y).toBeGreaterThan(beforeY)
    for (let frame = 31; frame <= HOST_FRAMES_TO_SETTLE; frame += 1) {
      bubbleEngine.step(frame * PHYSICS_STEP_MS)
    }
    expect(upper.isSleeping).toBe(true)
    bubbleEngine.destroy()
  })

  it('uses one low-static-friction contact material for stars and boundaries', () => {
    const bubbleEngine = new BubbleStarEngine({
      onScore: () => undefined,
      onNextStar: () => undefined,
      onGameOver: () => undefined,
      onSound: () => undefined,
    })
    bubbleEngine.start(0)
    expect(bubbleEngine.dropAt(210, 1_000)).toBe(true)
    const matterEngine = (bubbleEngine as unknown as { engine: Matter.Engine }).engine
    const contacts = Composite.allBodies(matterEngine.world)

    expect(contacts).toHaveLength(4)
    expect(contacts.every((body) => body.friction === 0.24)).toBe(true)
    expect(contacts.every((body) => body.frictionStatic === 0.2)).toBe(true)
    bubbleEngine.destroy()
  })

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
    const star = Composite.allBodies(matterEngine.world).find(
      (body) => (body.plugin as { game?: { kind?: string } }).game?.kind === 'star',
    )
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
    const star = Composite.allBodies(matterEngine.world).find(
      (body) => (body.plugin as { game?: { kind?: string } }).game?.kind === 'star',
    )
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
    expect(bodies.some((body) => body.isSleeping)).toBe(true)
    expect(maximumNominalOverlap(bodies)).toBeLessThanOrEqual(2)
  })

  it('moves a stabilized awakened stack left and right with symmetric centroid signs', () => {
    const left = tiltedCentroidDisplacement(-TILT_RADIANS)
    const right = tiltedCentroidDisplacement(TILT_RADIANS)

    expect(left).toBeLessThan(0)
    expect(right).toBeGreaterThan(0)
    expect(Math.abs(Math.abs(left) - Math.abs(right))).toBeLessThan(3)
  })

  it('visibly shifts a production-material stack at the fixed 15 degree tilt and resettles', () => {
    const left = tiltedProductionStack(-TILT_RADIANS)
    const right = tiltedProductionStack(TILT_RADIANS)

    expect(left.displacement).toBeLessThan(-40)
    expect(right.displacement).toBeGreaterThan(40)
    expect(left.awake).toBe(0)
    expect(right.awake).toBe(0)
    expect(left.overlap).toBeLessThanOrEqual(3)
    expect(right.overlap).toBeLessThanOrEqual(3)
  })
})
