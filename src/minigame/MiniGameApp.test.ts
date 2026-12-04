import { describe, expect, it, vi } from 'vitest'
import type {
  BubbleStarEngineEvents,
  BubbleStarEnginePort,
  BubbleStarSnapshot,
} from '../game/BubbleStarEngine'
import { GAME_SETTINGS_KEY } from '../game/gameSettings'
import { HIGH_SCORE_KEY } from '../game/scoreStorage'
import { readRun, writeRun, type SavedRun } from '../game/runStorage'
import { resumeButtons } from './hitMap'
import { HAS_STARTED_KEY, TUTORIAL_SEEN_KEY } from '../game/visitStorage'
import type { KeyValueStorage } from '../platform/keyValueStorage'
import { MiniGameApp, type MiniGameTouch } from './MiniGameApp'
import type { MiniGameLayout, Point, Rect } from './layout'

const rect = (x: number, y: number, width: number, height: number): Rect => ({
  x,
  y,
  width,
  height,
})

const layout: MiniGameLayout = {
  viewport: rect(0, 0, 400, 800),
  safeContent: rect(0, 0, 400, 800),
  hud: rect(0, 0, 400, 120),
  board: rect(0, 100, 400, 700),
  boardFrame: rect(0, 100, 400, 700),
  score: rect(0, 0, 100, 100),
  pipe: rect(130, 80, 140, 100),
  swapButton: rect(130, 80, 140, 100),
  utilityBar: rect(0, 756, 400, 44),
  settingsButton: rect(350, 90, 50, 50),
  mergeItemButton: rect(0, 756, 44, 44),
  homeCard: rect(40, 180, 320, 400),
  homeSettingsButton: rect(70, 410, 260, 50),
  startButton: rect(100, 500, 200, 60),
  dialog: rect(40, 200, 320, 360),
  settingsDialog: rect(40, 268, 320, 286),
  closeButton: rect(310, 210, 40, 40),
  soundToggle: rect(70, 320, 260, 50),
  previewToggle: rect(70, 400, 260, 50),
  tutorialButton: rect(70, 460, 260, 50),
  restartButton: rect(100, 480, 200, 60),
  gameOverScoreCard: rect(70, 320, 125, 64),
  gameOverHighScoreCard: rect(205, 320, 125, 64),
}

const center = (value: Rect): Point => ({
  x: value.x + value.width / 2,
  y: value.y + value.height / 2,
})

const touch = (identifier: number, point: Point): MiniGameTouch => ({ identifier, ...point })

const snapshot = (): BubbleStarSnapshot => ({
  now: 0,
  currentStar: { color: 'coral', tier: 1 },
  nextStar: { color: 'gold', tier: 1 },
  previewX: 210,
  waitingStarY: 72,
  stars: [],
  particles: [],
  rings: [],
  comboFeedback: [],
  items: { mergeCount: 0, mergeActive: false, selectedStarId: null },
  hasDanger: false,
  gameOver: false,
})

const createHarness = ({
  hasStarted = true,
  settings = { soundEnabled: true, showNext: true },
  highScore = 0,
  throwOnSet = false,
}: {
  hasStarted?: boolean
  settings?: { soundEnabled: boolean; showNext: boolean }
  highScore?: number
  throwOnSet?: boolean
} = {}) => {
  const values = new Map<string, string>()
  if (hasStarted) {
    values.set(HAS_STARTED_KEY, '1')
    values.set(TUTORIAL_SEEN_KEY, '1')
  }
  values.set(GAME_SETTINGS_KEY, JSON.stringify(settings))
  values.set(HIGH_SCORE_KEY, String(highScore))
  const storage: KeyValueStorage = {
    getItem: vi.fn((key: string) => values.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      if (throwOnSet) throw new Error('storage unavailable')
      values.set(key, value)
    }),
  }

  let now = 100
  let nextFrameId = 0
  const frameCallbacks = new Map<number, (now?: number) => void>()
  const engines: Array<
    BubbleStarEnginePort & {
      start: ReturnType<typeof vi.fn>
      step: ReturnType<typeof vi.fn>
      movePreview: ReturnType<typeof vi.fn>
      dropAt: ReturnType<typeof vi.fn>
      swapCurrentAndNext: ReturnType<typeof vi.fn>
      toggleMergeItem: ReturnType<typeof vi.fn>
      selectMergeStarAt: ReturnType<typeof vi.fn>
      getSnapshot: ReturnType<typeof vi.fn>
      setPreviewEnabled: ReturnType<typeof vi.fn>
      setPaused: ReturnType<typeof vi.fn>
      destroy: ReturnType<typeof vi.fn>
    }
  > = []
  const engineEvents: BubbleStarEngineEvents[] = []
  const engineFactory = vi.fn((events: BubbleStarEngineEvents) => {
    engineEvents.push(events)
    const engine = {
      start: vi.fn(),
      step: vi.fn(),
      movePreview: vi.fn(),
      dropAt: vi.fn(() => true),
      swapCurrentAndNext: vi.fn(() => true),
      toggleMergeItem: vi.fn(() => true),
      selectMergeStarAt: vi.fn(() => true),
      setGravityTilt: vi.fn(() => true),
      resetGravityTilt: vi.fn(),
      setPreviewEnabled: vi.fn(),
      setPaused: vi.fn(),
      getSnapshot: vi.fn(snapshot),
      destroy: vi.fn(),
    }
    engines.push(engine)
    return engine
  })
  const audio = {
    play: vi.fn(),
    setMuted: vi.fn(),
    suspend: vi.fn(),
    destroy: vi.fn(),
  }
  const render = vi.fn()
  const requestFrame = vi.fn((callback: (frameNow?: number) => void) => {
    const id = ++nextFrameId
    frameCallbacks.set(id, callback)
    return id
  })
  const cancelFrame = vi.fn((id: number) => frameCallbacks.delete(id))
  const setTiltEnabled = vi.fn()
  const dependencies = {
    storage,
    engineFactory,
    now: () => now,
    requestFrame,
    cancelFrame,
    audio,
    render,
    setTiltEnabled,
  }
  const app = new MiniGameApp(layout, dependencies)

  const tap = (region: Rect, identifier = 1) => {
    const point = center(region)
    app.touchStart(touch(identifier, point))
    app.touchEnd(touch(identifier, point))
  }

  return {
    app,
    audio,
    engineEvents,
    engineFactory,
    engines,
    frameCallbacks,
    layout,
    render,
    requestFrame,
    setTiltEnabled,
    storage,
    values,
    setNow(value: number) {
      now = value
    },
    runNextFrame() {
      const [id, callback] = frameCallbacks.entries().next().value ?? []
      if (id === undefined || callback === undefined) throw new Error('No frame is scheduled')
      frameCallbacks.delete(id)
      callback(now)
    },
    tap,
  }
}

describe('MiniGameApp', () => {
  it('keeps a recovered board paused through hide/show and confirms discarding it', () => {
    const run: SavedRun = {
      version: 1,
      score: 1000,
      magnets: 2,
      current: { color: 'mint', tier: 1 },
      next: { color: 'coral', tier: 2 },
      previewX: 210,
      misses: 0,
      cooldown: 0,
      combo: 0,
      comboRemaining: 0,
      bubbles: [],
      magnet: null,
    }
    const { primary, secondary } = resumeButtons(layout)
    for (const restart of [true, false]) {
      const h = createHarness({ highScore: 1800 })
      writeRun(h.storage, run)
      h.app.start()
      expect(h.app.getView()).toMatchObject({ resume: 'resume', score: 1000 })
      const engine = h.engines[0]
      expect(engine.start).toHaveBeenCalledWith(100, run)
      h.tap(layout.board)
      h.app.setHidden(true)
      h.app.setHidden(false)
      expect(engine.dropAt).not.toHaveBeenCalled()
      expect(engine.setPaused).toHaveBeenCalledExactlyOnceWith(true, 100)
      expect(h.setTiltEnabled).not.toHaveBeenCalledWith(true)
      h.tap(secondary)
      expect(h.app.getView().resume).toBe('confirm-restart')
      h.tap(secondary)
      expect(h.app.getView().resume).toBe('resume')
      expect(readRun(h.storage)).toEqual(run)
      if (restart) h.tap(secondary)
      h.tap(primary)
      expect(h.app.getView().resume).toBeUndefined()
      expect(h.app.getView().highScore).toBe(1800)
      if (restart) {
        expect(engine.destroy).toHaveBeenCalledOnce()
        expect(h.app.getView().score).toBe(0)
        h.engineEvents[0].onSave?.(run)
        expect(readRun(h.storage)).toBeNull()
      } else {
        expect(engine.setPaused).toHaveBeenLastCalledWith(false, 100)
        h.engineEvents[0].onScore(10)
        expect(h.app.getView().score).toBe(1010)
        expect(readRun(h.storage)).toEqual(run)
      }
      h.app.destroy()
    }
  })

  it('shows an unread tutorial to existing players even with preview off, retaining their settings on skip', () => {
    const h = createHarness({ settings: { showNext: false, soundEnabled: false }, highScore: 800 })
    h.values.delete(TUTORIAL_SEEN_KEY)
    h.app.start()
    expect(h.app.getView().tutorial?.step).toBe('aim')
    expect(h.values.has(TUTORIAL_SEEN_KEY)).toBe(false)
    h.tap(layout.utilityBar)
    expect(h.values.get(TUTORIAL_SEEN_KEY)).toBe('1')
    expect(h.app.getView()).toMatchObject({
      showSkipNotice: true,
      highScore: 800,
      settings: { showNext: false, soundEnabled: false },
    })
    h.setNow(5000)
    h.runNextFrame()
    expect(h.app.getView().showSkipNotice).toBe(false)
    h.app.destroy()
  })

  it('lets a new player miss, retry and merge without scoring, then starts a clean game', () => {
    const h = createHarness({ hasStarted: false })
    h.app.start()
    h.tap(layout.startButton)
    let now = 100
    const advance = (frames = 120) => {
      for (let frame = 0; frame < frames; frame++) {
        now += 17
        h.setNow(now)
        h.runNextFrame()
      }
    }
    const drop = (x: number) => h.tap(rect(x - 1, 410, 2, 2))
    drop(95)
    expect(h.app.getView().tutorial?.step).toBe('falling')
    drop(142)
    advance()
    expect(h.app.getView().tutorial?.step).toBe('swap')
    expect(h.app.getView().tutorial?.snapshot.currentStar.color).toBe('coral')
    h.tap(layout.swapButton)
    expect(h.app.getView().tutorial?.snapshot.currentStar.color).toBe('mint')
    expect(h.app.getView().tutorial?.step).toBe('match')
    drop(293)
    advance()
    h.tap(layout.swapButton)
    expect(h.app.getView().tutorial?.step).toBe('retry')
    drop(95)
    advance()
    const view = h.app.getView()
    expect(view.tutorial?.step).toBe('reward')
    expect(view.tutorial?.score).toBe(500)
    expect(
      view.tutorial?.snapshot.stars.some((s) => s.star.color === 'mint' && s.star.tier === 2),
    ).toBe(true)
    expect(view.score).toBe(0)
    expect(view.highScore).toBe(0)
    expect(h.values.get(HIGH_SCORE_KEY)).toBe('0')
    expect(h.engineFactory).not.toHaveBeenCalled()
    const button = rect(180, 535, 40, 40)
    h.tap(button)
    expect(h.app.getView().tutorial?.step).toBe('item')
    h.tap(layout.mergeItemButton)
    const left = rect(80, 758, 4, 4)
    const right = rect(316, 758, 4, 4)
    h.tap(left)
    expect(h.app.getView().tutorial?.step).toBe('pair')
    h.tap(left)
    expect(h.app.getView().tutorial?.step).toBe('select')
    h.tap(layout.mergeItemButton)
    expect(h.app.getView().tutorial?.snapshot.items.mergeCount).toBe(1)
    h.tap(layout.mergeItemButton)
    h.tap(right)
    h.tap(left)
    advance(10)
    expect(h.app.getView().tutorial?.step).toBe('combining')
    expect(h.app.getView().tutorial?.snapshot.items).toMatchObject({
      mergeInFlight: true,
      mergeCount: 1,
    })
    advance(30)
    expect(h.app.getView().tutorial?.step).toBe('combining')
    expect(h.app.getView().tutorial?.snapshot.items.mergeCount).toBe(0)
    expect(h.app.getView().tutorial?.snapshot.stars[0].x).toBeGreaterThan(300)
    expect(h.app.setGravityTilt(0.25, now)).toBe(false)
    advance()
    expect(h.app.getView().tutorial?.step).toBe('tilt')
    expect(h.setTiltEnabled).toHaveBeenLastCalledWith(true)
    expect(h.values.has(TUTORIAL_SEEN_KEY)).toBe(false)
    h.app.setHidden(true)
    expect(h.app.setGravityTilt(0.25, now)).toBe(false)
    h.app.setHidden(false)
    expect(h.app.setGravityTilt(0.25, now)).toBe(true)
    advance(180)
    expect(h.app.getView().tutorial?.step).toBe('rolled')
    expect(h.app.getView().tutorial?.snapshot.stars).toHaveLength(1)
    expect(h.app.getView().score).toBe(0)
    expect(h.values.has(TUTORIAL_SEEN_KEY)).toBe(false)
    h.tap(button)
    expect(h.app.getView().tutorial?.step).toBe('settings')
    expect(h.setTiltEnabled).toHaveBeenLastCalledWith(false)
    h.tap(layout.settingsButton)
    expect(h.app.getView().tutorial?.step).toBe('previewOn')
    h.tap(layout.closeButton)
    expect(h.app.getView().tutorial?.step).toBe('settings')
    h.tap(layout.settingsButton)
    h.tap(layout.previewToggle)
    advance(5)
    expect(h.app.getView().tutorial?.step).toBe('previewOff')
    expect(h.app.getView().settings.showNext).toBe(true)
    expect(h.values.has(TUTORIAL_SEEN_KEY)).toBe(false)
    h.tap(layout.tutorialButton)
    expect(h.app.getView().tutorial?.step).toBe('done')
    expect(h.setTiltEnabled).toHaveBeenLastCalledWith(false)
    h.tap(button)
    expect(h.values.get(TUTORIAL_SEEN_KEY)).toBe('1')
    expect(h.values.get(HAS_STARTED_KEY)).toBe('1')
    expect(h.app.getView().tutorial).toBeUndefined()
    expect(h.app.getView().snapshot?.stars).toEqual([])
    expect(h.engineFactory).toHaveBeenCalledOnce()
    h.app.destroy()
  })

  it('pauses the original game across tutorial replay, backgrounding and skip', () => {
    const h = createHarness({ highScore: 60 })
    h.app.start()
    const original = h.engines[0]
    h.engineEvents[0].onScore(30)
    h.tap(layout.settingsButton)
    h.tap(layout.tutorialButton)
    expect(h.app.getView().tutorial?.mode).toBe('replay')
    h.tap(layout.board)
    h.app.setHidden(true)
    h.setNow(30000)
    h.runNextFrame()
    h.app.setHidden(false)
    expect(h.app.getView().tutorial?.step).toBe('falling')
    expect(original.step).not.toHaveBeenCalled()
    expect(original.dropAt).not.toHaveBeenCalled()
    expect(original.setPaused).toHaveBeenCalledExactlyOnceWith(true, 100)
    h.tap(layout.utilityBar)
    expect(original.setPaused).toHaveBeenLastCalledWith(false, 30000)
    expect(h.app.getView()).toMatchObject({ score: 30, highScore: 60, settingsOpen: false })
    expect(h.engineFactory).toHaveBeenCalledOnce()
    expect(original.destroy).not.toHaveBeenCalled()
    h.app.destroy()
  })

  it('routes item taps and board selection with x/y, then returns to ordinary drops', () => {
    const harness = createHarness()
    harness.app.start()
    const engine = harness.engines[0]
    const state = snapshot()
    state.items.mergeCount = 1
    engine.getSnapshot.mockReturnValue(state)
    engine.toggleMergeItem.mockImplementation(() => {
      state.items.mergeActive = !state.items.mergeActive
      return true
    })
    harness.runNextFrame()
    harness.tap(layout.mergeItemButton)
    expect(engine.toggleMergeItem).toHaveBeenCalledOnce()
    expect(harness.app.getView().snapshot?.items.mergeActive).toBe(true)
    const point = touch(2, { x: 200, y: 450 })
    harness.app.touchStart(point)
    harness.app.touchMove(point)
    harness.app.touchEnd(point)
    expect(engine.selectMergeStarAt).toHaveBeenCalledExactlyOnceWith(210, 320, 100)
    expect(engine.dropAt).not.toHaveBeenCalled()
    expect(engine.movePreview).not.toHaveBeenCalled()
    harness.tap(layout.mergeItemButton)
    expect(harness.app.getView().snapshot?.items.mergeActive).toBe(false)
    harness.tap(layout.board)
    expect(engine.dropAt).toHaveBeenCalledOnce()
    harness.app.destroy()
  })

  it('discards board, swap and magnet taps that begin while the second bubble is flying', () => {
    const h = createHarness()
    h.app.start()
    const engine = h.engines[0]
    const state = snapshot()
    state.items = { mergeCount: 2, mergeActive: false, selectedStarId: null, mergeInFlight: true }
    engine.getSnapshot.mockReturnValue(state)
    h.runNextFrame()
    h.tap(layout.swapButton)
    h.tap(layout.mergeItemButton)
    const point = touch(1, center(layout.board))
    h.app.touchStart(point)
    state.items.mergeInFlight = false
    h.runNextFrame()
    h.app.touchEnd(point)
    expect(engine.swapCurrentAndNext).not.toHaveBeenCalled()
    expect(engine.toggleMergeItem).not.toHaveBeenCalled()
    expect(engine.dropAt).not.toHaveBeenCalled()
    h.tap(layout.board)
    expect(engine.dropAt).toHaveBeenCalledOnce()
    h.app.destroy()
  })

  it('cancels item touch gestures on interruption and ignores a release outside the board', () => {
    const harness = createHarness()
    harness.app.start()
    const engine = harness.engines[0]
    const state = snapshot()
    state.items = { mergeCount: 1, mergeActive: true, selectedStarId: 42 }
    engine.getSnapshot.mockReturnValue(state)
    harness.runNextFrame()
    const point = touch(1, { x: 200, y: 450 })
    harness.app.touchStart(point)
    harness.app.touchCancel(1)
    harness.app.touchEnd(point)
    harness.app.touchStart(point)
    harness.app.touchEnd({ ...point, y: 900 })
    harness.app.touchStart(point)
    harness.app.setHidden(true)
    harness.app.setHidden(false)
    harness.app.touchEnd(point)
    expect(engine.selectMergeStarAt).not.toHaveBeenCalled()
    expect(engine.dropAt).not.toHaveBeenCalled()
    harness.app.destroy()
  })

  it('coalesces drop and synchronous engine events into the next animation frame render', () => {
    const harness = createHarness()
    harness.app.start()
    harness.render.mockClear()
    harness.engines[0].dropAt.mockImplementation(() => {
      harness.engineEvents[0].onNextStar({ color: 'mint', tier: 1 }, 'generated')
      harness.engineEvents[0].onScore(10)
      harness.engineEvents[0].onScore(20)
      return true
    })

    harness.tap(layout.board)

    expect(harness.render).not.toHaveBeenCalled()
    expect(harness.app.getView()).toMatchObject({ score: 30, nextStar: { color: 'mint', tier: 1 } })

    harness.runNextFrame()
    expect(harness.render).toHaveBeenCalledOnce()
  })

  it('renders once after score and game-over callbacks fired during one engine step', () => {
    const harness = createHarness()
    harness.app.start()
    harness.render.mockClear()
    harness.engines[0].step.mockImplementation(() => {
      harness.engineEvents[0].onScore(10)
      harness.engineEvents[0].onScore(20)
      harness.engineEvents[0].onGameOver()
    })

    harness.runNextFrame()

    expect(harness.render).toHaveBeenCalledOnce()
    expect(harness.app.getView()).toMatchObject({ score: 30, gameOver: true })
  })

  it('still renders layout, settings, and visibility changes synchronously', () => {
    const harness = createHarness()
    harness.app.start()
    harness.render.mockClear()

    harness.app.resize({ ...layout, viewport: rect(0, 0, 430, 860) })
    expect(harness.render).toHaveBeenCalledOnce()

    harness.render.mockClear()
    harness.tap(layout.settingsButton)
    expect(harness.render).toHaveBeenCalledOnce()

    harness.render.mockClear()
    harness.app.setHidden(true)
    expect(harness.render).toHaveBeenCalledOnce()
  })

  it('toggles the score display while playing and resets it for a restart', () => {
    const harness = createHarness({ hasStarted: true, highScore: 50 })
    harness.app.start()
    harness.engineEvents[0].onScore(10)
    expect(harness.app.getView()).toMatchObject({
      scoreDisplayMode: 'current',
      displayedScore: 10,
    })

    harness.tap(layout.score)
    expect(harness.app.getView()).toMatchObject({
      scoreDisplayMode: 'high',
      displayedScore: 50,
    })

    harness.tap(layout.score, 2)
    expect(harness.app.getView()).toMatchObject({
      scoreDisplayMode: 'current',
      displayedScore: 10,
    })

    harness.tap(layout.score, 3)
    harness.engineEvents[0].onGameOver()
    harness.tap(layout.restartButton, 4)
    expect(harness.app.getView()).toMatchObject({
      scoreDisplayMode: 'current',
      displayedScore: 0,
    })
    expect(harness.engines[0].dropAt).not.toHaveBeenCalled()
  })

  it('persists first start, routes one board touch, scores, and restarts', () => {
    const harness = createHarness({ hasStarted: false })
    harness.app.start()
    expect(harness.app.getView().screen).toBe('home')
    expect(harness.engineFactory).not.toHaveBeenCalled()

    harness.tap(harness.layout.startButton)
    expect(harness.values.has(HAS_STARTED_KEY)).toBe(false)
    expect(harness.app.getView().tutorial?.step).toBe('aim')
    harness.tap(layout.utilityBar)
    expect(harness.values.get(HAS_STARTED_KEY)).toBe('1')
    expect(harness.app.getView().screen).toBe('playing')

    harness.app.touchStart(touch(2, { x: 100, y: 180 }))
    harness.app.touchMove(touch(2, { x: 120, y: 200 }))
    harness.app.touchEnd(touch(2, { x: 120, y: 200 }))
    expect(harness.engines[0].movePreview).toHaveBeenCalled()
    expect(harness.engines[0].dropAt).toHaveBeenCalledTimes(1)

    harness.engineEvents[0].onScore(30)
    harness.engineEvents[0].onGameOver()
    expect(harness.app.getView()).toMatchObject({
      screen: 'playing',
      gameOver: true,
      score: 30,
      highScore: 30,
    })
    expect(harness.values.get(HIGH_SCORE_KEY)).toBe('30')

    harness.tap(harness.layout.restartButton, 3)
    expect(harness.engineFactory).toHaveBeenCalledTimes(2)
    expect(harness.engines[0].destroy).toHaveBeenCalledTimes(1)
    expect(harness.app.getView()).toMatchObject({ gameOver: false, score: 0, highScore: 30 })
  })

  it('starts returning players immediately and advances one frame loop', () => {
    const harness = createHarness({ hasStarted: true, highScore: 50 })
    harness.app.start()

    expect(harness.app.getView()).toMatchObject({ screen: 'playing', highScore: 50 })
    expect(harness.engines[0].start).toHaveBeenCalledWith(100)
    expect(harness.requestFrame).toHaveBeenCalledTimes(1)

    harness.setNow(116)
    const [, callback] = [...harness.frameCallbacks.entries()][0]
    callback(116)
    expect(harness.engines[0].step).toHaveBeenCalledWith(116)
    expect(harness.requestFrame).toHaveBeenCalledTimes(2)

    harness.app.start()
    expect(harness.engineFactory).toHaveBeenCalledTimes(1)
    expect(harness.requestFrame).toHaveBeenCalledTimes(2)
  })

  it('uses one epoch clock for frames even when rAF timestamps are relative or absent', () => {
    const epoch = 1_700_000_000_000
    const harness = createHarness({ hasStarted: true })
    harness.setNow(epoch)
    harness.app.start()

    expect(harness.engines[0].start).toHaveBeenCalledWith(epoch)
    expect(harness.engines[0].getSnapshot).toHaveBeenLastCalledWith(epoch)

    harness.setNow(epoch + 16)
    const firstFrame = [...harness.frameCallbacks.values()][0]
    firstFrame(16)
    expect(harness.engines[0].step).toHaveBeenLastCalledWith(epoch + 16)
    expect(harness.engines[0].getSnapshot).toHaveBeenLastCalledWith(epoch + 16)
    expect(harness.render).toHaveBeenLastCalledWith(
      expect.objectContaining({
        now: epoch + 16,
      }),
    )

    harness.setNow(epoch + 32)
    const secondFrame = [...harness.frameCallbacks.values()][0]
    ;(secondFrame as () => void)()
    expect(harness.engines[0].step).toHaveBeenLastCalledWith(epoch + 32)
    expect(harness.engines[0].getSnapshot).toHaveBeenLastCalledWith(epoch + 32)
  })

  it.each([true, false])(
    'routes taps on the exposed preview only when visible (showNext=%s)',
    (showNext) => {
      const h = createHarness({ settings: { soundEnabled: true, showNext } })
      h.app.start()
      h.engineEvents[0].onNextStar({ color: 'mint', tier: 3 }, 'generated')
      h.setNow(2_000)
      h.runNextFrame()
      h.tap(rect(199, 229, 2, 2))
      expect(h.engines[0].swapCurrentAndNext).toHaveBeenCalledTimes(showNext ? 1 : 0)
      expect(h.engines[0].dropAt).toHaveBeenCalledTimes(showNext ? 0 : 1)
      h.tap(rect(246, 229, 2, 2))
      expect(h.engines[0].dropAt).toHaveBeenCalledTimes(showNext ? 1 : 2)
    },
  )

  it('timestamps generated next stars, preserves swap timing, and forwards sound events', () => {
    const harness = createHarness()
    harness.app.start()

    harness.setNow(150)
    harness.engineEvents[0].onNextStar({ color: 'mint', tier: 2 }, 'initial')
    expect(harness.app.getView()).toMatchObject({
      nextStar: { color: 'mint', tier: 2 },
      nextRevealId: 1,
      nextRevealStartedAt: 150,
    })
    harness.setNow(175)
    harness.engineEvents[0].onNextStar({ color: 'sky', tier: 1 }, 'swapped')
    expect(harness.app.getView()).toMatchObject({
      nextStar: { color: 'sky', tier: 1 },
      nextRevealId: 1,
      nextRevealStartedAt: 150,
    })
    harness.setNow(210)
    harness.engineEvents[0].onNextStar({ color: 'coral', tier: 1 }, 'generated')
    expect(harness.app.getView()).toMatchObject({
      nextStar: { color: 'coral', tier: 1 },
      nextRevealId: 2,
      nextRevealStartedAt: 210,
    })
    harness.engineEvents[0].onSound({ kind: 'clear' })
    expect(harness.audio.play).toHaveBeenCalledWith({ kind: 'clear' })
  })

  it('settles a reveal when preview is rapidly disabled and re-enabled without replaying swaps', () => {
    const harness = createHarness()
    harness.app.start()
    harness.setNow(150)
    harness.engineEvents[0].onNextStar({ color: 'mint', tier: 2 }, 'generated')

    harness.tap(layout.settingsButton)
    harness.setNow(200)
    harness.tap(layout.previewToggle, 2)
    harness.setNow(225)
    harness.tap(layout.previewToggle, 3)

    expect(harness.app.getView()).toMatchObject({
      settings: { showNext: true },
      nextRevealId: 1,
      nextRevealStartedAt: null,
    })

    harness.setNow(250)
    harness.engineEvents[0].onNextStar({ color: 'sky', tier: 1 }, 'swapped')
    expect(harness.app.getView()).toMatchObject({
      nextStar: { color: 'sky', tier: 1 },
      nextRevealId: 1,
      nextRevealStartedAt: null,
    })
  })

  it.each([
    ['settings', () => center(layout.settingsButton), 'open-settings'],
    ['swap', () => center(layout.swapButton), 'swap'],
  ] as const)(
    'routes overlapping %s controls before the board as %s',
    (_label, point, expected) => {
      const harness = createHarness()
      harness.app.start()
      const at = point()
      harness.app.touchStart(touch(1, at))
      harness.app.touchEnd(touch(1, at))

      if (expected === 'open-settings') {
        expect(harness.app.getView().settingsOpen).toBe(true)
      } else {
        expect(harness.engines[0].swapCurrentAndNext).toHaveBeenCalledTimes(1)
      }
      expect(harness.engines[0].dropAt).not.toHaveBeenCalled()
    },
  )

  it('ignores a second finger and cancels the first without dropping', () => {
    const harness = createHarness()
    harness.app.start()
    harness.app.touchStart(touch(1, center(layout.board)))
    harness.app.touchStart(touch(2, center(layout.board)))
    harness.app.touchCancel(1)
    harness.app.touchEnd(touch(2, center(layout.board)))
    expect(harness.engines[0].dropAt).not.toHaveBeenCalled()
  })

  it('requires UI touches to end inside their initial action region', () => {
    const harness = createHarness()
    harness.app.start()
    harness.app.touchStart(touch(1, center(layout.settingsButton)))
    harness.app.touchEnd(touch(1, center(layout.board)))
    expect(harness.app.getView().settingsOpen).toBe(false)
    expect(harness.engines[0].dropAt).not.toHaveBeenCalled()
  })

  it('toggles settings without recreating the engine and blocks swap when preview is disabled', () => {
    const harness = createHarness()
    harness.app.start()
    harness.tap(layout.settingsButton)
    harness.tap(layout.soundToggle, 2)
    expect(harness.app.getView().settings.soundEnabled).toBe(false)
    expect(harness.audio.setMuted).toHaveBeenLastCalledWith(true)

    harness.tap(layout.previewToggle, 3)
    expect(harness.app.getView().settings.showNext).toBe(false)
    expect(harness.engines[0].setPreviewEnabled).toHaveBeenLastCalledWith(false)
    harness.tap(layout.closeButton, 4)
    harness.tap(layout.swapButton, 5)

    expect(harness.engines[0].swapCurrentAndNext).not.toHaveBeenCalled()
    expect(harness.engineFactory).toHaveBeenCalledTimes(1)
    expect(harness.values.get(GAME_SETTINGS_KEY)).toBe(
      JSON.stringify({
        soundEnabled: false,
        showNext: false,
      }),
    )
  })

  it('composes hidden and settings pauses without premature resume', () => {
    const harness = createHarness()
    harness.app.start()
    harness.tap(layout.settingsButton)
    expect(harness.engines[0].setPaused).toHaveBeenLastCalledWith(true, 100)

    harness.setNow(120)
    harness.app.setHidden(true)
    expect(harness.audio.suspend).toHaveBeenCalledTimes(1)
    expect(harness.engines[0].setPaused).toHaveBeenCalledTimes(1)

    harness.setNow(140)
    harness.app.setHidden(false)
    expect(harness.engines[0].setPaused).toHaveBeenCalledTimes(1)

    harness.setNow(160)
    harness.tap(layout.closeButton, 2)
    expect(harness.engines[0].setPaused).toHaveBeenLastCalledWith(false, 160)

    harness.setNow(180)
    harness.app.setHidden(true)
    harness.engineEvents[0].onGameOver()
    harness.setNow(200)
    harness.app.setHidden(false)
    expect(harness.engines[0].setPaused).toHaveBeenLastCalledWith(true, 180)
  })

  it('enables tilt only while an active game can accept input', () => {
    const harness = createHarness({ hasStarted: false })
    harness.app.start()
    expect(harness.setTiltEnabled.mock.calls).toEqual([[false]])

    harness.tap(layout.startButton)
    harness.tap(layout.utilityBar)
    harness.tap(layout.settingsButton, 2)
    harness.tap(layout.closeButton, 3)
    harness.app.setHidden(true)
    harness.app.setHidden(true)
    harness.app.setHidden(false)
    harness.engineEvents[0].onGameOver()
    harness.tap(layout.restartButton, 4)
    harness.app.destroy()

    expect(harness.setTiltEnabled.mock.calls).toEqual([
      [false],
      [true],
      [false],
      [true],
      [false],
      [true],
      [false],
      [true],
      [false],
    ])
  })

  it('continues the session when storage writes fail', () => {
    const harness = createHarness({ hasStarted: false, throwOnSet: true })
    harness.app.start()
    harness.tap(layout.startButton)
    harness.tap(layout.utilityBar)
    harness.engineEvents[0].onScore(20)
    harness.tap(layout.settingsButton, 2)
    harness.tap(layout.soundToggle, 3)

    expect(harness.app.getView()).toMatchObject({
      screen: 'playing',
      score: 20,
      highScore: 20,
      fatalError: null,
      settings: { soundEnabled: false, showNext: true },
    })
  })

  it('resize rerenders and destroy cancels input, frames, engine, and audio', () => {
    const harness = createHarness()
    harness.app.start()
    const resized = { ...layout, viewport: rect(0, 0, 500, 900) }
    harness.app.resize(resized)
    expect(harness.app.getView().layout).toBe(resized)

    harness.app.destroy()
    expect(harness.engines[0].destroy).toHaveBeenCalledTimes(1)
    expect(harness.audio.destroy).toHaveBeenCalledTimes(1)
    const renders = harness.render.mock.calls.length
    harness.tap(layout.board)
    expect(harness.engines[0].dropAt).not.toHaveBeenCalled()
    expect(harness.render).toHaveBeenCalledTimes(renders)
  })
})
