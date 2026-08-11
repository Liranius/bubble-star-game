import { describe, expect, it, vi } from 'vitest'
import type { BubbleStarSnapshot } from '../game/BubbleStarEngine'
import type { Canvas2D, CanvasGradient2D } from '../game/canvas2d'
import { BUBBLE_STAR_UI_DESIGN } from '../ui/bubbleStarUiDesign'
import type { MiniGameLayout, Rect } from './layout'
import { MiniGameRenderer, type MiniGameView } from './MiniGameRenderer'

const rect = (x: number, y: number, width: number, height: number): Rect => ({
  x,
  y,
  width,
  height,
})

const layout: MiniGameLayout = {
  viewport: rect(0, 0, 390, 844),
  safeContent: rect(8, 100, 374, 736),
  hud: rect(8, 100, 374, 96),
  board: rect(8, 196, 374, 570),
  boardFrame: rect(3, 191, 384, 580),
  score: rect(8, 100, 90, 41),
  pipe: rect(133, 100, 124, 93),
  swapButton: rect(133, 100, 124, 93),
  settingsButton: rect(338, 100, 44, 44),
  homeCard: rect(35, 250, 320, 390),
  homeSettingsButton: rect(55, 466, 280, 52),
  startButton: rect(93, 546, 204, 56),
  dialog: rect(35, 270, 320, 350),
  closeButton: rect(299, 282, 44, 44),
  soundToggle: rect(55, 389, 280, 52),
  previewToggle: rect(55, 466, 280, 52),
  restartButton: rect(55, 536, 280, 56),
  gameOverScoreCard: rect(55, 360, 135, 64),
  gameOverHighScoreCard: rect(200, 360, 135, 64),
}

const snapshot: BubbleStarSnapshot = {
  now: 0,
  currentStar: { color: 'coral', tier: 1 },
  nextStar: { color: 'gold', tier: 1 },
  previewX: 210,
  waitingStarY: 72,
  stars: [],
  particles: [],
  rings: [],
  comboFeedback: [],
  hasDanger: false,
  gameOver: false,
}

type PathCommand =
  | { kind: 'moveTo' | 'lineTo'; x: number; y: number }
  | { kind: 'arc'; x: number; y: number; radius: number }

interface PathRecord {
  commands: PathCommand[]
  fill?: string | object
  stroke?: string | object
  lineWidth?: number
}

interface GradientRecord {
  kind: 'linear' | 'radial'
  stops: Array<[number, string]>
}

interface FillRectRecord {
  rect: Rect
  style: string | object
}

interface Recording {
  fillRects: FillRectRecord[]
  gradients: GradientRecord[]
  paths: PathRecord[]
}

const createRecordingContext = ({ gradients = true } = {}): {
  context: Canvas2D
  recording: Recording
} => {
  const recording: Recording = { fillRects: [], gradients: [], paths: [] }
  let activePath: PathCommand[] = []
  const context = {
    fillStyle: '',
    font: '',
    globalAlpha: 1,
    lineJoin: '',
    lineWidth: 1,
    shadowBlur: 0,
    shadowColor: '',
    strokeStyle: '',
    textAlign: '',
    textBaseline: '',
    save: vi.fn(),
    restore: vi.fn(),
    setTransform: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    rotate: vi.fn(),
    beginPath: vi.fn(() => { activePath = [] }),
    closePath: vi.fn(),
    moveTo: vi.fn((x: number, y: number) => activePath.push({ kind: 'moveTo', x, y })),
    lineTo: vi.fn((x: number, y: number) => activePath.push({ kind: 'lineTo', x, y })),
    quadraticCurveTo: vi.fn(),
    arc: vi.fn((x: number, y: number, radius: number) => {
      activePath.push({ kind: 'arc', x, y, radius })
    }),
    ellipse: vi.fn(),
    clearRect: vi.fn(),
    fillRect: vi.fn((x: number, y: number, width: number, height: number) => {
      recording.fillRects.push({ rect: { x, y, width, height }, style: context.fillStyle })
    }),
    fill: vi.fn(() => {
      recording.paths.push({ commands: [...activePath], fill: context.fillStyle })
    }),
    stroke: vi.fn(() => {
      recording.paths.push({
        commands: [...activePath],
        stroke: context.strokeStyle,
        lineWidth: context.lineWidth,
      })
    }),
    setLineDash: vi.fn(),
    fillText: vi.fn(),
    shadowOffsetX: 0,
    shadowOffsetY: 0,
  } satisfies Omit<Canvas2D, 'createLinearGradient' | 'createRadialGradient'>

  if (gradients) {
    const gradient = (kind: GradientRecord['kind']): CanvasGradient2D => {
      const value: GradientRecord = { kind, stops: [] }
      recording.gradients.push(value)
      return { addColorStop: (offset, color) => value.stops.push([offset, color]) }
    }
    Object.assign(context, {
      createLinearGradient: vi.fn(() => gradient('linear')),
      createRadialGradient: vi.fn(() => gradient('radial')),
    })
  }

  return { context: context as Canvas2D, recording }
}

const view = (overrides: Partial<MiniGameView> = {}): MiniGameView => ({
  layout,
  screen: 'home',
  settingsOpen: false,
  gameOver: false,
  score: 0,
  highScore: 42,
  displayedScore: 42,
  nextStar: { color: 'gold', tier: 1 },
  nextRevealId: 0,
  nextRevealStartedAt: null,
  now: 100,
  settings: { soundEnabled: true, showNext: true },
  snapshot: null,
  fatalError: null,
  ...overrides,
})

const pathIsInside = (path: PathRecord, bounds: Rect): boolean => {
  const points = path.commands.filter(
    (command): command is PathCommand => command.kind !== 'arc' || command.radius >= 0,
  )
  return points.length > 0 && points.every(command => (
    command.x >= bounds.x
    && command.x <= bounds.x + bounds.width
    && command.y >= bounds.y
    && command.y <= bounds.y + bounds.height
  ))
}

describe('MiniGameRenderer', () => {
  it('layers two radial accents over the cream page background', () => {
    const { context, recording } = createRecordingContext()
    new MiniGameRenderer().render(context, view())

    expect(recording.fillRects[0]).toEqual({
      rect: layout.viewport,
      style: BUBBLE_STAR_UI_DESIGN.colors.cream,
    })
    expect(recording.gradients.filter(({ kind }) => kind === 'radial')).toHaveLength(2)
    expect(recording.fillRects.slice(1, 3).map(({ style }) => style)).toEqual([
      expect.any(Object),
      expect.any(Object),
    ])
  })

  it('draws the raised home card, purple eyebrow, in-card gear setting, and raised start action', () => {
    const { context, recording } = createRecordingContext()
    new MiniGameRenderer().render(context, view())

    expect(recording.paths.some(path => path.fill === 'rgba(40, 51, 95, 0.14)')).toBe(true)
    expect(recording.paths.some(path => path.fill === BUBBLE_STAR_UI_DESIGN.colors.primary)).toBe(true)
    expect(recording.paths.some(path => (
      path.stroke === BUBBLE_STAR_UI_DESIGN.colors.ink
      && pathIsInside(path, layout.homeSettingsButton)
      && path.commands.filter(({ kind }) => kind === 'lineTo').length >= 20
    ))).toBe(true)
    expect(context.fillText).toHaveBeenCalledWith('设置', expect.any(Number), expect.any(Number))
    expect(context.fillText).toHaveBeenCalledWith('开始游戏', expect.any(Number), expect.any(Number))
    expect(recording.paths.some(path => path.fill === BUBBLE_STAR_UI_DESIGN.colors.primaryDark)).toBe(true)
  })

  it('draws the green pipe, animated next star, yellow gear HUD button, and shared board transform', () => {
    const { context, recording } = createRecordingContext()
    new MiniGameRenderer().render(context, view({
      screen: 'playing',
      score: 30,
      highScore: 42,
      displayedScore: 77,
      snapshot,
      nextRevealStartedAt: 0,
      now: 250,
    }))

    expect(recording.gradients.filter(({ kind }) => kind === 'linear')).toHaveLength(3)
    expect(context.translate).toHaveBeenCalledWith(layout.board.x, layout.board.y)
    expect(context.scale).toHaveBeenCalledWith(
      layout.board.width / 420,
      layout.board.height / 640,
    )
    expect(context.translate).toHaveBeenCalledWith(0, expect.any(Number))
    expect(context.fillText).toHaveBeenCalledWith('77', expect.any(Number), expect.any(Number))
    expect(recording.paths.some(path => (
      path.stroke === BUBBLE_STAR_UI_DESIGN.colors.ink
      && pathIsInside(path, layout.settingsButton)
      && path.commands.filter(({ kind }) => kind === 'lineTo').length >= 20
    ))).toBe(true)
    expect(context.fillText).not.toHaveBeenCalledWith('设置', expect.any(Number), expect.any(Number))
  })

  it('scales the next-star reveal distance with the shared pipe geometry', () => {
    const { context } = createRecordingContext()
    const halfPipe = rect(layout.pipe.x, layout.pipe.y, 62, 46.5)
    new MiniGameRenderer().render(context, view({
      layout: { ...layout, pipe: halfPipe, swapButton: halfPipe },
      screen: 'playing',
      snapshot,
      nextRevealStartedAt: 0,
      now: 250,
    }))

    expect(context.translate).toHaveBeenCalledWith(0, -12)
  })

  it('keeps a settled next star at rest after preview is re-enabled', () => {
    const { context } = createRecordingContext()
    new MiniGameRenderer().render(context, view({
      screen: 'playing',
      snapshot,
      nextRevealStartedAt: null,
      now: 225,
    }))

    const negativeVerticalTranslations = vi.mocked(context.translate).mock.calls.filter(
      ([x, y]) => x === 0 && y < 0,
    )
    expect(negativeVerticalTranslations).toEqual([])
  })

  it.each([
    [390, 20, 7],
    [760, 20, 7],
    [761, 30, 12],
  ])('uses the PWA board frame geometry at viewport width %d', (
    viewportWidth,
    radius,
    shadowOffset,
  ) => {
    const { context, recording } = createRecordingContext()
    new MiniGameRenderer().render(context, view({
      layout: {
        ...layout,
        viewport: { ...layout.viewport, width: viewportWidth },
      },
      screen: 'playing',
      snapshot: null,
    }))

    const boardShadow = recording.paths.find(
      path => path.fill === 'rgba(40, 51, 95, 0.14)',
    )
    const boardPanel = recording.paths.find(
      path => path.fill === BUBBLE_STAR_UI_DESIGN.colors.paper,
    )
    expect(boardShadow?.commands[0]).toEqual({
      kind: 'moveTo',
      x: layout.boardFrame.x + radius,
      y: layout.boardFrame.y + shadowOffset,
    })
    expect(boardPanel?.commands[0]).toEqual({
      kind: 'moveTo',
      x: layout.boardFrame.x + radius,
      y: layout.boardFrame.y,
    })
  })

  it('draws a yellow-bordered settings dialog with two square checkboxes', () => {
    const { context, recording } = createRecordingContext()
    new MiniGameRenderer().render(context, view({ settingsOpen: true }))

    expect(recording.paths.some(path => (
      path.stroke === BUBBLE_STAR_UI_DESIGN.colors.warmYellow
      && path.lineWidth === BUBBLE_STAR_UI_DESIGN.border.dialog
    ))).toBe(true)
    const checkboxStrokes = recording.paths.filter(path => (
      path.lineWidth === 3
      && (path.stroke === BUBBLE_STAR_UI_DESIGN.colors.primary
        || path.stroke === BUBBLE_STAR_UI_DESIGN.colors.ink)
      && path.commands.length > 0
    ))
    expect(checkboxStrokes).toHaveLength(2)
    expect(context.fillText).toHaveBeenCalledWith('开启音效', expect.any(Number), expect.any(Number))
    expect(context.fillText).toHaveBeenCalledWith('展示下一个', expect.any(Number), expect.any(Number))
  })

  it('draws the green game-over overlay, separate score cards, and full-width restart action', () => {
    const { context, recording } = createRecordingContext()
    new MiniGameRenderer().render(context, view({
      screen: 'playing',
      gameOver: true,
      score: 30,
      snapshot: { ...snapshot, gameOver: true },
    }))

    expect(recording.fillRects).toContainEqual({
      rect: layout.viewport,
      style: BUBBLE_STAR_UI_DESIGN.colors.gameOverOverlay,
    })
    expect(context.fillText).toHaveBeenCalledWith('本局分数', expect.any(Number), expect.any(Number))
    expect(context.fillText).toHaveBeenCalledWith('30', expect.any(Number), expect.any(Number))
    expect(context.fillText).toHaveBeenCalledWith('最高纪录', expect.any(Number), expect.any(Number))
    expect(context.fillText).toHaveBeenCalledWith('42', expect.any(Number), expect.any(Number))
    expect(recording.paths.filter(path => path.fill === BUBBLE_STAR_UI_DESIGN.colors.cream)).toHaveLength(2)
    expect(recording.paths.some(path => (
      path.fill === BUBBLE_STAR_UI_DESIGN.colors.primary
      && path.commands.some(command => command.kind === 'moveTo'
        && command.x === layout.restartButton.x + Math.min(18, layout.restartButton.height / 2))
    ))).toBe(true)
  })

  it('renders fatal errors after every other overlay', () => {
    const { context } = createRecordingContext()
    new MiniGameRenderer().render(context, view({
      screen: 'playing',
      settingsOpen: true,
      gameOver: true,
      snapshot,
      fatalError: '启动失败',
    }))

    const texts = vi.mocked(context.fillText).mock.calls.map(([text]) => text)
    expect(texts.at(-1)).toBe('启动失败')
  })

  it('falls back to solid colors when canvas gradients are unavailable', () => {
    const { context, recording } = createRecordingContext({ gradients: false })
    expect(() => new MiniGameRenderer().render(context, view({
      screen: 'playing',
      snapshot,
    }))).not.toThrow()

    expect(recording.fillRects[0]).toEqual({
      rect: layout.viewport,
      style: BUBBLE_STAR_UI_DESIGN.colors.cream,
    })
    expect(recording.fillRects.some(({ style }) => (
      style === BUBBLE_STAR_UI_DESIGN.colors.pipeStemStops[1]
    ))).toBe(true)
  })
})
