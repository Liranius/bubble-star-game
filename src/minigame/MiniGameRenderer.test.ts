import { describe, expect, it, vi } from 'vitest'
import { ITEM_REWARD_FLIGHT_MS } from '../game/gameItems'
import type { BubbleStarSnapshot } from '../game/BubbleStarEngine'
import type { Canvas2D, CanvasGradient2D } from '../game/canvas2d'
import { getStarColor } from '../game/starConfig'
import { BUBBLE_STAR_UI_DESIGN } from '../ui/bubbleStarUiDesign'
import { calculateMiniGameLayout, type MiniGameLayout, type Rect } from './layout'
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
  pipe: rect(133, 0, 124, 93),
  swapButton: rect(133, 49, 124, 44),
  utilityBar: rect(8, 792, 374, 44),
  settingsButton: rect(338, 792, 44, 44),
  mergeItemButton: rect(8, 792, 44, 44),
  homeCard: rect(35, 250, 320, 390),
  homeSettingsButton: rect(55, 466, 280, 52),
  startButton: rect(93, 546, 204, 56),
  dialog: rect(25, 338, 340, 260),
  settingsDialog: rect(35, 330, 320, 286),
  closeButton: rect(291, 342, 44, 44),
  soundToggle: rect(55, 396, 280, 52),
  previewToggle: rect(55, 458, 280, 52),
  tutorialButton: rect(55, 520, 280, 52),
  restartButton: rect(45, 508, 300, 52),
  gameOverScoreCard: rect(45, 420, 145, 64),
  gameOverHighScoreCard: rect(200, 420, 145, 64),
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
  items: { mergeCount: 0, mergeActive: false, selectedStarId: null },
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

interface TextRecord {
  value: string
  x: number
  y: number
  font: string
}

interface Recording {
  clips: PathCommand[][]
  fillRects: FillRectRecord[]
  gradients: GradientRecord[]
  operations: string[]
  paths: PathRecord[]
  texts: TextRecord[]
}

const gradientIncludes = (style: string | object, color: string): boolean =>
  typeof style === 'object' &&
  style !== null &&
  'stops' in style &&
  Array.isArray(style.stops) &&
  style.stops.some((stop: unknown) => Array.isArray(stop) && stop[1] === color)

const createRecordingContext = ({ gradients = true } = {}): {
  context: Canvas2D
  recording: Recording
} => {
  const recording: Recording = {
    clips: [],
    fillRects: [],
    gradients: [],
    operations: [],
    paths: [],
    texts: [],
  }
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
    save: vi.fn(() => recording.operations.push('save')),
    restore: vi.fn(() => recording.operations.push('restore')),
    setTransform: vi.fn(),
    translate: vi.fn(() => recording.operations.push('translate')),
    scale: vi.fn(),
    rotate: vi.fn(),
    beginPath: vi.fn(() => {
      activePath = []
      recording.operations.push('beginPath')
    }),
    clip: vi.fn(() => {
      recording.clips.push([...activePath])
      recording.operations.push('clip')
    }),
    closePath: vi.fn(),
    moveTo: vi.fn((x: number, y: number) => activePath.push({ kind: 'moveTo', x, y })),
    bezierCurveTo: vi.fn(),
    lineTo: vi.fn((x: number, y: number) => activePath.push({ kind: 'lineTo', x, y })),
    quadraticCurveTo: vi.fn(),
    arc: vi.fn((x: number, y: number, radius: number) => {
      activePath.push({ kind: 'arc', x, y, radius })
    }),
    ellipse: vi.fn(),
    clearRect: vi.fn(),
    fillRect: vi.fn((x: number, y: number, width: number, height: number) => {
      recording.fillRects.push({ rect: { x, y, width, height }, style: context.fillStyle })
      if (x === 0 && y === 0 && width === 420 && height === 640 && context.fillStyle === '#fff4d6')
        recording.operations.push('board-cream')
      if (gradientIncludes(context.fillStyle, BUBBLE_STAR_UI_DESIGN.colors.pipeStemStops[0]))
        recording.operations.push('pipe')
    }),
    fill: vi.fn(() => {
      recording.paths.push({ commands: [...activePath], fill: context.fillStyle })
      if (
        context.fillStyle === getStarColor('gold').fill &&
        !recording.operations.includes('next-star')
      )
        recording.operations.push('next-star')
      if (context.fillStyle === BUBBLE_STAR_UI_DESIGN.shadow.raised) {
        recording.operations.push('frame-shadow')
      }
      if (context.fillStyle === BUBBLE_STAR_UI_DESIGN.colors.paper) {
        recording.operations.push('frame-face')
      }
      if (gradientIncludes(context.fillStyle, BUBBLE_STAR_UI_DESIGN.colors.settingsStops[0]))
        recording.operations.push('settings-face')
    }),
    stroke: vi.fn(() => {
      recording.paths.push({
        commands: [...activePath],
        stroke: context.strokeStyle,
        lineWidth: context.lineWidth,
      })
    }),
    setLineDash: vi.fn(),
    fillText: vi.fn((value: string, x: number, y: number) => {
      recording.texts.push({ value, x, y, font: context.font })
      if (
        value === '42' &&
        x === layout.score.x + layout.score.width / 2 &&
        y === layout.score.y + layout.score.height / 2
      )
        recording.operations.push('score')
    }),
    shadowOffsetX: 0,
    shadowOffsetY: 0,
  } satisfies Omit<Canvas2D, 'createLinearGradient' | 'createRadialGradient'>

  if (gradients) {
    const gradient = (kind: GradientRecord['kind']): CanvasGradient2D => {
      const value: GradientRecord = { kind, stops: [] }
      recording.gradients.push(value)
      return {
        ...value,
        addColorStop: (offset, color) => value.stops.push([offset, color]),
      }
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
  scoreDisplayMode: 'current',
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
  return (
    points.length > 0 &&
    points.every(
      (command) =>
        command.x >= bounds.x &&
        command.x <= bounds.x + bounds.width &&
        command.y >= bounds.y &&
        command.y <= bounds.y + bounds.height,
    )
  )
}

const pathBounds = (path: PathRecord): Rect => {
  const xs = path.commands.map((command) => command.x)
  const ys = path.commands.map((command) => command.y)
  const x = Math.min(...xs)
  const y = Math.min(...ys)
  return rect(x, y, Math.max(...xs) - x, Math.max(...ys) - y)
}

const textBounds = ({ value, x, y, font }: TextRecord): Rect => {
  const size = Number(/ ([\d.]+)px /.exec(font)?.[1] ?? 0)
  let width = 0
  for (const character of value) width += size * (character.charCodeAt(0) < 128 ? 0.62 : 1)
  return rect(x - width / 2, y - size / 2, width, size)
}

const overlaps = (left: Rect, right: Rect): boolean =>
  left.x < right.x + right.width &&
  left.x + left.width > right.x &&
  left.y < right.y + right.height &&
  left.y + left.height > right.y

const fitsInside = (inner: Rect, outer: Rect): boolean =>
  inner.x >= outer.x &&
  inner.x + inner.width <= outer.x + outer.width &&
  inner.y >= outer.y &&
  inner.y + inner.height <= outer.y + outer.height

const containingSaveIndex = (operations: string[], operationIndex: number): number => {
  let nestedRestores = 0
  for (let index = operationIndex - 1; index >= 0; index -= 1) {
    if (operations[index] === 'restore') nestedRestores += 1
    if (operations[index] !== 'save') continue
    if (nestedRestores === 0) return index
    nestedRestores -= 1
  }
  return -1
}

const matchingRestoreIndex = (operations: string[], saveIndex: number): number => {
  let depth = 0
  for (let index = saveIndex; index < operations.length; index += 1) {
    if (operations[index] === 'save') depth += 1
    if (operations[index] !== 'restore') continue
    depth -= 1
    if (depth === 0) return index
  }
  return -1
}

describe('MiniGameRenderer', () => {
  it.each([
    ['ios', '在「限制动作数据」中移除微信', '允许访问设备动作与方向或传感器'],
    ['android', '允许访问设备动作与方向或传感器', '在「限制动作数据」中移除微信'],
  ] as const)(
    'shows only the %s instructions when tilt data is missing',
    (tiltHelp, expected, other) => {
      const { context, recording } = createRecordingContext()
      new MiniGameRenderer().render(
        context,
        view({
          screen: 'playing',
          tutorial: { mode: 'first', step: 'tilt', tiltHelp, snapshot, score: 500 },
        }),
      )
      const labels = recording.texts.map((t) => t.value)
      expect(labels).toContain('暂未收到倾斜数据')
      expect(labels).toContain(expected)
      expect(labels).not.toContain(other)
      expect(labels).toContain('下一步')
    },
  )

  it.each([rect(8, 792, 44, 44), rect(105, 620, 48, 48)])(
    'centers the tutorial arrow over the actual magnet slot %o',
    (slot) => {
      const { context, recording } = createRecordingContext()
      new MiniGameRenderer().render(
        context,
        view({
          screen: 'playing',
          layout: { ...layout, mergeItemButton: slot },
          tutorial: { mode: 'first', step: 'item', snapshot, score: 500 },
        }),
      )
      expect(context.translate).toHaveBeenCalledWith(slot.x + slot.width / 2, slot.y - 24)
      expect(recording.texts.map((t) => t.value)).toContain('5 / 8')
    },
  )

  it('draws item stock in the bottom-left slot and keeps the empty slot visible', () => {
    const renderer = new MiniGameRenderer()
    const stocked = createRecordingContext()
    renderer.render(
      stocked.context,
      view({
        screen: 'playing',
        snapshot: { ...snapshot, items: { mergeCount: 3, mergeActive: true, selectedStarId: 1 } },
      }),
    )
    const badge = stocked.recording.texts.find((item) => item.value === '3')!
    expect(badge.x).toBeLessThan(layout.mergeItemButton.x + layout.mergeItemButton.width + 10)
    expect(badge.y).toBeGreaterThan(layout.boardFrame.y + layout.boardFrame.height)
    const bottomLabels = (recording: Recording) =>
      recording.texts.filter((item) => item.y >= layout.utilityBar.y).map((item) => item.value)
    expect(bottomLabels(stocked.recording)).toEqual(['3'])
    const empty = createRecordingContext()
    renderer.render(empty.context, view({ screen: 'playing', snapshot }))
    expect(empty.recording.paths.some((path) => path.fill === '#cbd0d3')).toBe(true)
    expect(empty.recording.texts).toContainEqual(
      expect.objectContaining({ value: '0', x: badge.x, y: badge.y }),
    )
    expect(bottomLabels(empty.recording)).toEqual(['0'])
  })

  it('draws the reward at the scoring point and at the slot centre outside the board clip', () => {
    const renderer = new MiniGameRenderer()
    const start = { x: 210, y: 320, bornAt: 100 }
    const at = (now: number) => {
      const { context } = createRecordingContext()
      renderer.render(
        context,
        view({
          screen: 'playing',
          snapshot: { ...snapshot, now, rewardFlights: [start] },
        }),
      )
      return vi
        .mocked(context.arc)
        .mock.calls.filter((call) => call[2] === 15)
        .at(-1)!
    }
    const [x, y] = at(100)
    expect(x).toBeCloseTo(layout.board.x + layout.board.width / 2)
    expect(y).toBeCloseTo(layout.board.y + layout.board.height / 2)
    expect(at(240)[1]).toBeLessThan(y)
    const end = at(100 + ITEM_REWARD_FLIGHT_MS)
    expect(end[0]).toBeCloseTo(layout.mergeItemButton.x + layout.mergeItemButton.width / 2)
    expect(end[1]).toBeCloseTo(layout.mergeItemButton.y + layout.mergeItemButton.height / 2)
  })

  it('uses one injected painter for board stars, the waiting star, and the pipe preview', () => {
    const { context } = createRecordingContext()
    const painter = {
      drawGlow: vi.fn(),
      drawEntity: vi.fn(),
      drawComplete: vi.fn(),
    }
    const boardStar = {
      id: 1,
      x: 120,
      y: 240,
      vx: 0,
      vy: 0,
      angle: 0.25,
      angularVelocity: 0,
      star: { color: 'coral' as const, tier: 1 as const },
    }

    new MiniGameRenderer(painter).render(
      context,
      view({
        screen: 'playing',
        snapshot: { ...snapshot, stars: [boardStar] },
        settings: { soundEnabled: true, showNext: true },
      }),
    )

    expect(painter.drawGlow).toHaveBeenCalledWith(
      expect.anything(),
      boardStar.x,
      boardStar.y,
      boardStar.star,
      1,
      1,
    )
    expect(painter.drawEntity).toHaveBeenCalledWith(
      expect.anything(),
      boardStar.x,
      boardStar.y,
      boardStar.star,
      boardStar.angle,
      1,
      1,
    )
    expect(painter.drawComplete).toHaveBeenCalledWith(
      expect.anything(),
      snapshot.previewX,
      snapshot.waitingStarY,
      snapshot.currentStar,
      0,
      0.78,
    )
    const pipeScale = layout.pipe.width / 124
    expect(painter.drawComplete).toHaveBeenCalledWith(
      expect.anything(),
      layout.pipe.x + layout.pipe.width / 2,
      layout.pipe.y + layout.pipe.height + (24 - 16) * pipeScale,
      { color: 'gold', tier: 1 },
      0,
      1,
      pipeScale,
    )
  })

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

    expect(recording.paths.some((path) => path.fill === 'rgba(40, 51, 95, 0.14)')).toBe(true)
    expect(recording.paths.some((path) => path.fill === BUBBLE_STAR_UI_DESIGN.colors.primary)).toBe(
      true,
    )
    expect(
      recording.paths.some(
        (path) =>
          path.stroke === BUBBLE_STAR_UI_DESIGN.colors.ink &&
          pathIsInside(path, layout.homeSettingsButton) &&
          path.commands.filter(({ kind }) => kind === 'lineTo').length >= 8,
      ),
    ).toBe(true)
    expect(context.fillText).toHaveBeenCalledWith('设置', expect.any(Number), expect.any(Number))
    expect(context.fillText).toHaveBeenCalledWith(
      '开始游戏',
      expect.any(Number),
      expect.any(Number),
    )
    expect(
      recording.paths.some((path) => path.fill === BUBBLE_STAR_UI_DESIGN.colors.primaryDark),
    ).toBe(true)
  })

  it('draws the green pipe, animated next star, yellow gear HUD button, and shared board transform', () => {
    const { context, recording } = createRecordingContext()
    new MiniGameRenderer().render(
      context,
      view({
        screen: 'playing',
        score: 30,
        highScore: 42,
        displayedScore: 77,
        snapshot,
        nextRevealStartedAt: 0,
        now: 250,
      }),
    )

    expect(recording.gradients.filter(({ kind }) => kind === 'linear')).toHaveLength(3)
    expect(context.translate).toHaveBeenCalledWith(layout.board.x, layout.board.y)
    expect(context.scale).toHaveBeenCalledWith(layout.board.width / 420, layout.board.height / 640)
    expect(context.translate).toHaveBeenCalledWith(0, expect.any(Number))
    expect(context.fillText).toHaveBeenCalledWith('77', expect.any(Number), expect.any(Number))
    expect(
      recording.paths.some(
        (path) =>
          path.stroke === BUBBLE_STAR_UI_DESIGN.colors.ink &&
          pathIsInside(path, layout.settingsButton) &&
          path.commands.filter(({ kind }) => kind === 'lineTo').length >= 8,
      ),
    ).toBe(true)
    const settingsFacePaths = recording.paths.filter((path) =>
      BUBBLE_STAR_UI_DESIGN.colors.settingsStops.every((color) =>
        gradientIncludes(path.fill ?? '', color),
      ),
    )
    expect(settingsFacePaths).toHaveLength(1)
    const settingsFacePath = settingsFacePaths[0]!
    expect(pathIsInside(settingsFacePath, layout.settingsButton)).toBe(true)
    expect(pathIsInside(settingsFacePath, layout.utilityBar)).toBe(true)
    expect(overlaps(layout.boardFrame, layout.utilityBar)).toBe(false)

    const settingsFaceBounds = pathBounds(settingsFacePath)
    const expectedInset =
      (layout.settingsButton.width - BUBBLE_STAR_UI_DESIGN.control.hudSettingsVisualSize) / 2
    expect(settingsFaceBounds.x).toBeCloseTo(layout.settingsButton.x + expectedInset)
    expect(settingsFaceBounds.y).toBeCloseTo(layout.settingsButton.y + expectedInset)
    expect(settingsFaceBounds.width).toBe(BUBBLE_STAR_UI_DESIGN.control.hudSettingsVisualSize)
    expect(settingsFaceBounds.height).toBe(BUBBLE_STAR_UI_DESIGN.control.hudSettingsVisualSize)
    expect(context.fillText).not.toHaveBeenCalledWith(
      '设置',
      expect.any(Number),
      expect.any(Number),
    )
  })

  it('clips only the board drawing scope to the inner rounded frame', () => {
    const { context, recording } = createRecordingContext()
    new MiniGameRenderer().render(
      context,
      view({
        screen: 'playing',
        snapshot,
      }),
    )

    expect(context.clip).toHaveBeenCalledOnce()
    const clipIndex = recording.operations.indexOf('clip')
    const boardSaveIndex = containingSaveIndex(recording.operations, clipIndex)
    const boardRestoreIndex = matchingRestoreIndex(recording.operations, boardSaveIndex)
    const semanticOperations = new Set([
      'frame-shadow',
      'frame-face',
      'board-cream',
      'score',
      'next-star',
      'pipe',
      'settings-face',
    ])
    const boardSequence = recording.operations.flatMap((operation, index) => {
      if (index === boardSaveIndex) return ['board-save']
      if (index === clipIndex) return ['board-clip']
      if (index === boardRestoreIndex) return ['board-restore']
      return semanticOperations.has(operation) ? [operation] : []
    })

    expect(boardSaveIndex).toBeGreaterThanOrEqual(0)
    expect(boardRestoreIndex).toBeGreaterThan(clipIndex)
    expect(boardSequence).toEqual([
      'frame-shadow',
      'frame-face',
      'board-save',
      'board-clip',
      'board-cream',
      'board-restore',
      'score',
      'next-star',
      'pipe',
      'settings-face',
    ])
  })

  it.each([
    [760, BUBBLE_STAR_UI_DESIGN.radius.mobileGameCard],
    [761, BUBBLE_STAR_UI_DESIGN.radius.gameCard],
  ])('uses the active inner board radius at viewport width %d', (viewportWidth, outerRadius) => {
    const { context, recording } = createRecordingContext()
    new MiniGameRenderer().render(
      context,
      view({
        layout: {
          ...layout,
          viewport: { ...layout.viewport, width: viewportWidth },
        },
        screen: 'playing',
        snapshot,
      }),
    )

    const actualBorder = layout.board.x - layout.boardFrame.x
    expect(recording.clips[0][0]).toEqual({
      kind: 'moveTo',
      x: layout.board.x + Math.max(0, outerRadius - actualBorder),
      y: layout.board.y,
    })
  })

  it('scales the next-star reveal distance with the shared pipe geometry', () => {
    const { context } = createRecordingContext()
    const halfPipe = rect(layout.pipe.x, layout.pipe.y, 62, 93)
    new MiniGameRenderer().render(
      context,
      view({
        layout: { ...layout, pipe: halfPipe, swapButton: halfPipe },
        screen: 'playing',
        snapshot,
        nextRevealStartedAt: 0,
        now: 250,
      }),
    )

    expect(context.translate).toHaveBeenCalledWith(0, -12)
    expect(context.translate).toHaveBeenCalledWith(164, 97)
  })

  it('keeps a settled next star at rest after preview is re-enabled', () => {
    const { context } = createRecordingContext()
    new MiniGameRenderer().render(
      context,
      view({
        screen: 'playing',
        snapshot,
        nextRevealStartedAt: null,
        now: 225,
      }),
    )

    const negativeVerticalTranslations = vi
      .mocked(context.translate)
      .mock.calls.filter(([x, y]) => x === 0 && y < 0)
    expect(negativeVerticalTranslations).toEqual([])
  })

  it.each([
    [390, 20, 7],
    [760, 20, 7],
    [761, 30, 12],
  ])(
    'uses the PWA board frame geometry at viewport width %d',
    (viewportWidth, radius, shadowOffset) => {
      const { context, recording } = createRecordingContext()
      new MiniGameRenderer().render(
        context,
        view({
          layout: {
            ...layout,
            viewport: { ...layout.viewport, width: viewportWidth },
          },
          screen: 'playing',
          snapshot: null,
        }),
      )

      const boardShadow = recording.paths.find((path) => path.fill === 'rgba(40, 51, 95, 0.14)')
      const boardPanel = recording.paths.find(
        (path) => path.fill === BUBBLE_STAR_UI_DESIGN.colors.paper,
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
    },
  )

  it('draws a yellow-bordered settings dialog with two square checkboxes', () => {
    const { context, recording } = createRecordingContext()
    new MiniGameRenderer().render(context, view({ settingsOpen: true }))

    expect(
      recording.paths.some(
        (path) =>
          path.stroke === BUBBLE_STAR_UI_DESIGN.colors.warmYellow &&
          path.lineWidth === BUBBLE_STAR_UI_DESIGN.border.dialog,
      ),
    ).toBe(true)
    const checkboxStrokes = recording.paths.filter(
      (path) =>
        path.lineWidth === 3 &&
        (path.stroke === BUBBLE_STAR_UI_DESIGN.colors.primary ||
          path.stroke === BUBBLE_STAR_UI_DESIGN.colors.ink) &&
        path.commands.length > 0,
    )
    expect(checkboxStrokes).toHaveLength(2)
    expect(context.fillText).toHaveBeenCalledWith(
      '开启音效',
      expect.any(Number),
      expect.any(Number),
    )
    expect(context.fillText).toHaveBeenCalledWith(
      '展示下一个',
      expect.any(Number),
      expect.any(Number),
    )
  })

  it('draws settings entirely from the purpose-specific dialog rectangle', () => {
    const settingsDialog = rect(45, 100, 300, 286)
    const gameOverDialog = rect(35, 400, 320, 350)
    const settingsLayout: MiniGameLayout = {
      ...layout,
      dialog: gameOverDialog,
      settingsDialog,
      closeButton: rect(289, 112, 44, 44),
      soundToggle: rect(65, 170, 260, 52),
      previewToggle: rect(65, 232, 260, 52),
      tutorialButton: rect(65, 294, 260, 52),
    }
    const { context, recording } = createRecordingContext()
    new MiniGameRenderer().render(
      context,
      view({
        layout: settingsLayout,
        settingsOpen: true,
      }),
    )

    const border = recording.paths.find(
      (path) =>
        path.stroke === BUBBLE_STAR_UI_DESIGN.colors.warmYellow &&
        path.lineWidth === BUBBLE_STAR_UI_DESIGN.border.dialog,
    )
    expect(border).toBeDefined()
    expect(pathIsInside(border!, settingsDialog)).toBe(true)
    expect(pathIsInside(border!, gameOverDialog)).toBe(false)

    for (const value of ['设置', '开启音效', '展示下一个', '新手教学']) {
      const record = recording.texts.filter((textRecord) => textRecord.value === value).at(-1)
      expect(record).toBeDefined()
      expect(fitsInside(textBounds(record!), settingsDialog)).toBe(true)
    }
  })

  it('draws the green game-over overlay, separate score cards, and full-width restart action', () => {
    const { context, recording } = createRecordingContext()
    new MiniGameRenderer().render(
      context,
      view({
        screen: 'playing',
        gameOver: true,
        score: 30,
        snapshot: { ...snapshot, gameOver: true },
      }),
    )

    expect(recording.fillRects).toContainEqual({
      rect: layout.viewport,
      style: BUBBLE_STAR_UI_DESIGN.colors.gameOverOverlay,
    })
    expect(context.fillText).toHaveBeenCalledWith(
      '本局分数',
      expect.any(Number),
      expect.any(Number),
    )
    expect(context.fillText).toHaveBeenCalledWith('30', expect.any(Number), expect.any(Number))
    expect(context.fillText).toHaveBeenCalledWith(
      '最高纪录',
      expect.any(Number),
      expect.any(Number),
    )
    expect(context.fillText).toHaveBeenCalledWith('42', expect.any(Number), expect.any(Number))
    expect(
      recording.paths.filter((path) => path.fill === BUBBLE_STAR_UI_DESIGN.colors.cream),
    ).toHaveLength(2)
    expect(
      recording.paths.some(
        (path) =>
          path.fill === BUBBLE_STAR_UI_DESIGN.colors.primary &&
          path.commands.some(
            (command) =>
              command.kind === 'moveTo' &&
              command.x === layout.restartButton.x + Math.min(18, layout.restartButton.height / 2),
          ),
      ),
    ).toBe(true)
    const title = recording.texts.find(({ value }) => value === '游戏结束')
    expect(title).toMatchObject({
      x: layout.dialog.x + layout.dialog.width / 2,
      y: layout.dialog.y + 54,
      font: expect.stringContaining('900 32px'),
    })
    const scale = layout.dialog.width / BUBBLE_STAR_UI_DESIGN.layout.maxDialogWidth
    const scoreCardBottom = layout.gameOverScoreCard.y + layout.gameOverScoreCard.height
    expect(layout.restartButton.y - scoreCardBottom).toBeCloseTo(24 * scale)
  })

  it('fits game-over typography into the calculated 320x480 mini-game layout', () => {
    const shortLayout = calculateMiniGameLayout({
      width: 320,
      height: 480,
      pixelRatio: 2,
      safeArea: { left: 0, top: 20, right: 320, bottom: 460 },
      menuButton: { left: 230, top: 24, right: 312, bottom: 56 },
    })
    const { context, recording } = createRecordingContext()
    new MiniGameRenderer().render(
      context,
      view({
        layout: shortLayout,
        screen: 'playing',
        gameOver: true,
        score: 123456,
        highScore: 987654,
        displayedScore: 987654,
        snapshot: { ...snapshot, gameOver: true },
      }),
    )

    const byValue = (value: string) =>
      textBounds(recording.texts.filter((record) => record.value === value).at(-1)!)
    const title = byValue('游戏结束')
    const scoreLabel = byValue('本局分数')
    const scoreValue = byValue('123456')
    const highLabel = byValue('最高纪录')
    const highValue = byValue('987654')

    expect(overlaps(title, shortLayout.gameOverScoreCard)).toBe(false)
    expect(overlaps(title, shortLayout.gameOverHighScoreCard)).toBe(false)
    expect(fitsInside(scoreLabel, shortLayout.gameOverScoreCard)).toBe(true)
    expect(fitsInside(scoreValue, shortLayout.gameOverScoreCard)).toBe(true)
    expect(overlaps(scoreLabel, scoreValue)).toBe(false)
    expect(fitsInside(highLabel, shortLayout.gameOverHighScoreCard)).toBe(true)
    expect(fitsInside(highValue, shortLayout.gameOverHighScoreCard)).toBe(true)
    expect(overlaps(highLabel, highValue)).toBe(false)
  })

  it('renders fatal errors after every other overlay', () => {
    const { context } = createRecordingContext()
    new MiniGameRenderer().render(
      context,
      view({
        screen: 'playing',
        settingsOpen: true,
        gameOver: true,
        snapshot,
        fatalError: '启动失败',
      }),
    )

    const texts = vi.mocked(context.fillText).mock.calls.map(([text]) => text)
    expect(texts.at(-1)).toBe('启动失败')
  })

  it('reads shared border and shadow colors instead of renderer-local literals', () => {
    const colors = BUBBLE_STAR_UI_DESIGN.colors as unknown as Record<string, string>
    const shadow = BUBBLE_STAR_UI_DESIGN.shadow as unknown as Record<string, string>
    const originals = {
      whiteBorder: colors.whiteBorder,
      subtleBorder: colors.subtleBorder,
      raised: shadow.raised,
      dialog: shadow.dialog,
      control: shadow.control,
    }

    try {
      Object.assign(colors, {
        whiteBorder: '#010203',
        subtleBorder: '#040506',
      })
      Object.assign(shadow, {
        raised: '#070809',
        dialog: '#0a0b0c',
        control: '#0d0e0f',
      })

      const home = createRecordingContext()
      new MiniGameRenderer().render(home.context, view())
      expect(home.recording.paths.some((path) => path.fill === '#070809')).toBe(true)
      expect(home.recording.paths.some((path) => path.stroke === '#040506')).toBe(true)

      const playing = createRecordingContext()
      new MiniGameRenderer().render(
        playing.context,
        view({
          screen: 'playing',
          snapshot: null,
        }),
      )
      expect(playing.recording.paths.some((path) => path.fill === '#070809')).toBe(true)
      expect(playing.recording.paths.some((path) => path.stroke === '#010203')).toBe(true)

      const settings = createRecordingContext()
      new MiniGameRenderer().render(settings.context, view({ settingsOpen: true }))
      expect(settings.recording.paths.some((path) => path.fill === '#0a0b0c')).toBe(true)
      expect(settings.recording.paths.some((path) => path.fill === '#0d0e0f')).toBe(true)
    } finally {
      Object.assign(colors, {
        whiteBorder: originals.whiteBorder,
        subtleBorder: originals.subtleBorder,
      })
      Object.assign(shadow, {
        raised: originals.raised,
        dialog: originals.dialog,
        control: originals.control,
      })
    }
  })

  it('falls back to solid colors when canvas gradients are unavailable', () => {
    const { context, recording } = createRecordingContext({ gradients: false })
    expect(() =>
      new MiniGameRenderer().render(
        context,
        view({
          screen: 'playing',
          snapshot,
        }),
      ),
    ).not.toThrow()

    expect(recording.fillRects[0]).toEqual({
      rect: layout.viewport,
      style: BUBBLE_STAR_UI_DESIGN.colors.cream,
    })
    expect(
      recording.fillRects.some(
        ({ style }) => style === BUBBLE_STAR_UI_DESIGN.colors.pipeStemStops[1],
      ),
    ).toBe(true)
  })
})
