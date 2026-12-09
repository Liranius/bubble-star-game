// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { BubbleStarEngine } from './BubbleStarEngine'
import { readRun, RUN_KEY, writeRun, type SavedBubble, type SavedRun } from './runStorage'

function localStore() {
  const data = new Map<string, string>()
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  }
}

function launch(storage: ReturnType<typeof localStore>, now: number) {
  const onScore = vi.fn()
  const onGameOver = vi.fn()
  const game = new BubbleStarEngine({
    onScore,
    onGameOver,
    onNextStar: vi.fn(),
    onSound: vi.fn(),
    onSave: (run) => writeRun(storage, run),
  })
  game.start(now, readRun(storage) ?? undefined)
  return { game, onScore, onGameOver }
}

const bubble = (x: number): SavedBubble => ({
  star: { color: 'mint', tier: 1 },
  x,
  y: 616,
  angle: 0,
  vx: 0,
  vy: 0,
  spin: 0,
  sleeping: true,
  falling: false,
  age: 700,
  danger: null,
})

const saved = (): SavedRun => ({
  version: 1,
  score: 990,
  magnets: 1,
  current: { color: 'sky', tier: 2 },
  next: { color: 'gold', tier: 3 },
  previewX: 160,
  misses: 3,
  cooldown: 0,
  combo: 0,
  comboRemaining: 0,
  bubbles: [bubble(80), bubble(340)],
  magnet: null,
})

describe('local run recovery', () => {
  it('leaves a shallow wedge between two grounded bubbles asleep', () => {
    const store = localStore()
    const run = saved()
    run.bubbles = [
      { ...bubble(210), y: 610, star: { color: 'gold', tier: 1 } },
      bubble(163),
      bubble(257),
    ]
    writeRun(store, run)
    const { game } = launch(store, 0)
    expect(game.getSnapshot(0).stars.every((star) => star.sleeping)).toBe(true)
    game.destroy()
  })

  it('wakes a disconnected sleeping stack on load but keeps it still until resume', () => {
    const store = localStore()
    const run = saved()
    run.bubbles = [
      { ...bubble(24), y: 352, star: { color: 'coral', tier: 1 } },
      { ...bubble(24), y: 400 },
      { ...bubble(280), y: 568, star: { color: 'gold', tier: 1 } },
      bubble(280),
    ]
    writeRun(store, run)
    const { game, onScore } = launch(store, 0)
    game.setPaused(true, 0)
    game.step(5000)
    expect(game.getSnapshot(5000).stars).toMatchObject([
      { sleeping: false, y: 352 },
      { sleeping: false, y: 400 },
      { sleeping: true, y: 568 },
      { sleeping: true, y: 616 },
    ])
    game.setPaused(false, 5000)
    for (let t = 5010; t <= 9000; t += 10) game.step(t)
    const stars = game.getSnapshot(9000).stars
    expect(stars[0].y).toBeGreaterThan(560)
    expect(stars[1].y).toBeGreaterThan(615)
    expect(stars.every((star) => star.sleeping)).toBe(true)
    expect(onScore).not.toHaveBeenCalled()
    expect(readRun(store)?.bubbles[1].y).toBeGreaterThan(615)
    game.destroy()
  })

  it('saves the first drop, pipe swap and moving board without a hide event', () => {
    const store = localStore()
    const { game } = launch(store, 0)
    game.step(1010)
    game.setPaused(true, 1010)
    expect(readRun(store)).toBeNull()
    game.setPaused(false, 1010)
    expect(game.dropAt(170, 1010.1)).toBe(true)
    const dropped = readRun(store)!
    expect(dropped.bubbles).toMatchObject([{ x: 170, falling: true, age: 0 }])
    expect(game.swapCurrentAndNext()).toBe(true)
    expect(readRun(store)).toMatchObject({ current: dropped.next, next: dropped.current })
    for (let t = 1020; t <= 2020; t += 10) game.step(t)
    game.destroy()
    const stored = readRun(store)!
    expect(stored.bubbles[0].y).toBeGreaterThan(dropped.bubbles[0].y)
    const restored = launch(store, 5).game
    expect(restored.getSnapshot(5)).toMatchObject({
      currentStar: stored.current,
      nextStar: stored.next,
      previewX: 170,
      stars: [{ x: stored.bubbles[0].x, y: stored.bubbles[0].y, star: stored.bubbles[0].star }],
    })
    restored.destroy()
  })

  it('preserves motion, combo, generator state and cooldown across a paused relaunch', () => {
    const store = localStore()
    const run = saved()
    Object.assign(run, { combo: 3, comboRemaining: 820, cooldown: 120 })
    Object.assign(run.bubbles[0], {
      y: 512,
      angle: 0.5,
      vx: 1.5,
      vy: 2,
      spin: 0.25,
      sleeping: false,
    })
    writeRun(store, run)
    const { game } = launch(store, 10)
    game.setPaused(true, 10)
    game.step(100000)
    game.saveRun(100000)
    expect(readRun(store)).toEqual(run)
    game.setPaused(false, 100000)
    expect(game.dropAt(200, 100119)).toBe(false)
    expect(game.dropAt(200, 100120)).toBe(true)
    game.destroy()
  })

  it('resumes an interrupted attraction and commits one spend and one reward at contact', () => {
    const store = localStore()
    writeRun(store, saved())
    const { game } = launch(store, 1000)
    expect(game.toggleMergeItem(1000)).toBe(true)
    expect(game.selectMergeStarAt(80, 616, 1020)).toBe(true)
    game.destroy()
    const second = launch(store, 80).game
    expect(second.selectMergeStarAt(340, 616, 100)).toBe(true)
    second.step(200)
    second.setPaused(true, 200)
    second.destroy()
    expect(readRun(store)).toMatchObject({
      score: 990,
      magnets: 1,
      magnet: { first: 0, second: 1, elapsed: 100 },
    })
    const { game: restored, onScore } = launch(store, 5)
    restored.setPaused(true, 5)
    restored.step(10000)
    restored.setPaused(false, 10000)
    restored.step(10199)
    expect(onScore).not.toHaveBeenCalled()
    expect(restored.getSnapshot(10199).items.mergeInFlight).toBe(true)
    restored.step(10200)
    expect(onScore).toHaveBeenCalledExactlyOnceWith(10)
    expect(readRun(store)).toMatchObject({
      score: 1000,
      magnets: 1,
      magnet: null,
      bubbles: [{ x: 80, star: { tier: 2 } }],
    })
    restored.destroy()
    const next = launch(store, 0)
    next.game.step(500)
    expect(next.onScore).not.toHaveBeenCalled()
    expect(next.game.getSnapshot(500).items.mergeCount).toBe(1)
    next.game.destroy()
  })

  it('lets an unsupported bubble drop below the danger line after resume', () => {
    const store = localStore()
    const run = saved()
    Object.assign(run.bubbles[0], { y: 104, danger: { remaining: 250, settling: 0 } })
    writeRun(store, run)
    const { game, onGameOver } = launch(store, 5)
    for (let t = 15; t <= 1005; t += 10) game.step(t)
    expect(game.getSnapshot(1005).hasDanger).toBe(false)
    expect(game.getSnapshot(1005).stars[0].y).toBeGreaterThan(136)
    expect(onGameOver).not.toHaveBeenCalled()
    game.destroy()
  })

  it('counts only remaining simulated danger time and never restores a lost round', () => {
    const store = localStore()
    const run = saved()
    // The bubble over the line must actually be supported for the entire countdown.
    run.bubbles = Array.from({ length: 12 }, (_, i) => ({
      ...bubble(80),
      y: 616 - i * 48,
      star: { color: i % 2 ? 'gold' : 'mint', tier: 1 },
    }))
    run.bubbles[11].danger = { remaining: 250, settling: 0 }
    writeRun(store, run)
    const { game, onGameOver } = launch(store, 5)
    game.setPaused(true, 5)
    game.step(10000)
    game.setPaused(false, 10000)
    for (let t = 10010; t <= 10240; t += 10) game.step(t)
    expect(onGameOver).not.toHaveBeenCalled()
    expect(game.getSnapshot(10240).hasDanger).toBe(true)
    game.step(10260)
    expect(onGameOver).toHaveBeenCalledTimes(1)
    game.setPaused(true, 10260)
    game.saveRun(10260)
    expect(store.getItem(RUN_KEY)).toBeNull()
    game.destroy()
  })

  it('ignores invalid state and unavailable storage', () => {
    const store = localStore()
    store.setItem(RUN_KEY, '{')
    expect(readRun(store)).toBeNull()
    for (const corrupt of [
      { version: 2 },
      { bubbles: [null] },
      { magnet: { first: 0, second: 0, elapsed: 10 } },
      { magnet: { first: 0, second: 2, elapsed: 10 } },
      { cooldown: 1e8 },
    ]) {
      store.setItem(RUN_KEY, JSON.stringify({ ...saved(), ...corrupt }))
      expect(readRun(store)).toBeNull()
    }
    const fail = () => {
      throw new Error('unavailable')
    }
    const locked = { getItem: fail, setItem: fail }
    expect(readRun(locked)).toBeNull()
    expect(writeRun(locked, saved())).toBe(false)
  })
})
