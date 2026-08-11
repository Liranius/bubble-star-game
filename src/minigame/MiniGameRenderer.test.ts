import { describe, expect, it, vi } from 'vitest'
import type { BubbleStarSnapshot } from '../game/BubbleStarEngine'
import type { Canvas2D } from '../game/canvas2d'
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
  boardFrame: rect(8, 196, 374, 570),
  score: rect(8, 100, 90, 80),
  pipe: rect(133, 100, 124, 80),
  swapButton: rect(133, 100, 124, 80),
  settingsButton: rect(338, 100, 44, 44),
  homeCard: rect(35, 250, 320, 390),
  homeSettingsButton: rect(55, 466, 280, 52),
  startButton: rect(93, 546, 204, 56),
  dialog: rect(35, 270, 320, 350),
  closeButton: rect(299, 282, 44, 44),
  soundToggle: rect(55, 389, 280, 52),
  previewToggle: rect(55, 466, 280, 52),
  restartButton: rect(93, 536, 204, 56),
  gameOverScoreCard: rect(55, 389, 135, 64),
  gameOverHighScoreCard: rect(200, 389, 135, 64),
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

const createRecordingContext = (): Canvas2D => ({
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
  beginPath: vi.fn(),
  closePath: vi.fn(),
  moveTo: vi.fn(),
  lineTo: vi.fn(),
  quadraticCurveTo: vi.fn(),
  arc: vi.fn(),
  ellipse: vi.fn(),
  clearRect: vi.fn(),
  fillRect: vi.fn(),
  fill: vi.fn(),
  stroke: vi.fn(),
  setLineDash: vi.fn(),
  fillText: vi.fn(),
  createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
  createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
  shadowOffsetX: 0,
  shadowOffsetY: 0,
})

const view = (overrides: Partial<MiniGameView> = {}): MiniGameView => ({
  layout,
  screen: 'home',
  settingsOpen: false,
  gameOver: false,
  score: 0,
  highScore: 42,
  nextStar: { color: 'gold', tier: 1 },
  nextRevealId: 0,
  settings: { soundEnabled: true, showNext: true },
  snapshot: null,
  fatalError: null,
  ...overrides,
})

describe('MiniGameRenderer', () => {
  it('draws home, playing HUD, settings, and game-over states from one view model', () => {
    const context = createRecordingContext()
    const renderer = new MiniGameRenderer()

    renderer.render(context, view())
    expect(context.fillText).toHaveBeenCalledWith('气泡星星', expect.any(Number), expect.any(Number))
    expect(context.fillText).toHaveBeenCalledWith('开始游戏', expect.any(Number), expect.any(Number))
    expect(context.fillText).toHaveBeenCalledWith('历史最高分  42', expect.any(Number), expect.any(Number))

    vi.mocked(context.fillText).mockClear()
    renderer.render(context, view({
      screen: 'playing',
      settingsOpen: true,
      score: 30,
      highScore: 42,
      snapshot,
    }))
    expect(context.fillText).toHaveBeenCalledWith('42', expect.any(Number), expect.any(Number))
    expect(context.fillText).toHaveBeenCalledWith('设置', expect.any(Number), expect.any(Number))
    expect(context.fillText).toHaveBeenCalledWith('开启音效', expect.any(Number), expect.any(Number))
    expect(context.fillText).toHaveBeenCalledWith('展示下一个', expect.any(Number), expect.any(Number))

    vi.mocked(context.fillText).mockClear()
    renderer.render(context, view({
      screen: 'playing',
      gameOver: true,
      score: 30,
      highScore: 42,
      snapshot: { ...snapshot, gameOver: true },
    }))
    expect(context.fillText).toHaveBeenCalledWith('游戏结束', expect.any(Number), expect.any(Number))
    expect(context.fillText).toHaveBeenCalledWith('本局分数  30', expect.any(Number), expect.any(Number))
    expect(context.fillText).toHaveBeenCalledWith('最高纪录  42', expect.any(Number), expect.any(Number))
    expect(context.fillText).toHaveBeenCalledWith('再玩一次', expect.any(Number), expect.any(Number))
  })

  it('maps the shared board renderer into the layout board and draws fatal errors last', () => {
    const context = createRecordingContext()
    const renderer = new MiniGameRenderer()

    renderer.render(context, view({
      screen: 'playing',
      snapshot,
      fatalError: '启动失败',
    }))

    expect(context.translate).toHaveBeenCalledWith(layout.board.x, layout.board.y)
    expect(context.scale).toHaveBeenCalledWith(
      layout.board.width / 420,
      layout.board.height / 640,
    )
    const texts = vi.mocked(context.fillText).mock.calls.map(([text]) => text)
    expect(texts.at(-1)).toBe('启动失败')
  })
})
