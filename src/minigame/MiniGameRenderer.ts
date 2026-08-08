import {
  BUBBLE_STAR_DESIGN_HEIGHT,
  BUBBLE_STAR_DESIGN_WIDTH,
  type BubbleStarSnapshot,
} from '../game/BubbleStarEngine'
import { drawBubbleStarBoard } from '../game/BubbleStarBoardRenderer'
import type { Canvas2D } from '../game/canvas2d'
import type { GameSettings } from '../game/gameSettings'
import { drawBubbleStar } from '../game/starDrawing'
import type { StarKind } from '../game/starConfig'
import type { MiniGameLayout, Rect } from './layout'

export interface MiniGameView {
  layout: MiniGameLayout
  screen: 'home' | 'playing'
  settingsOpen: boolean
  gameOver: boolean
  score: number
  highScore: number
  nextStar: StarKind
  nextRevealId: number
  settings: GameSettings
  snapshot: BubbleStarSnapshot | null
  fatalError: string | null
}

const COLORS = {
  background: '#eef3ff',
  paper: '#fbfcff',
  ink: '#28335f',
  muted: 'rgba(40, 51, 95, 0.78)',
  primary: '#7161d9',
  primaryDark: '#5747bd',
  softBlue: '#7dd3fc',
  boardFrame: '#ffffff',
  overlay: 'rgba(40, 51, 95, 0.76)',
} as const

const roundRect = (context: Canvas2D, rect: Rect, radius: number): void => {
  const safeRadius = Math.max(0, Math.min(radius, rect.width / 2, rect.height / 2))
  const right = rect.x + rect.width
  const bottom = rect.y + rect.height
  context.beginPath()
  context.moveTo(rect.x + safeRadius, rect.y)
  context.lineTo(right - safeRadius, rect.y)
  context.arc(right - safeRadius, rect.y + safeRadius, safeRadius, -Math.PI / 2, 0)
  context.lineTo(right, bottom - safeRadius)
  context.arc(right - safeRadius, bottom - safeRadius, safeRadius, 0, Math.PI / 2)
  context.lineTo(rect.x + safeRadius, bottom)
  context.arc(rect.x + safeRadius, bottom - safeRadius, safeRadius, Math.PI / 2, Math.PI)
  context.lineTo(rect.x, rect.y + safeRadius)
  context.arc(rect.x + safeRadius, rect.y + safeRadius, safeRadius, Math.PI, Math.PI * 1.5)
  context.closePath()
}

const fillRounded = (
  context: Canvas2D,
  rect: Rect,
  radius: number,
  fill: string,
  stroke?: string,
): void => {
  context.save()
  roundRect(context, rect, radius)
  context.fillStyle = fill
  context.fill()
  if (stroke) {
    context.strokeStyle = stroke
    context.lineWidth = 2
    context.stroke()
  }
  context.restore()
}

const text = (
  context: Canvas2D,
  value: string,
  x: number,
  y: number,
  size: number,
  color: string = COLORS.ink,
  weight = 600,
): void => {
  context.save()
  context.fillStyle = color
  context.font = `${weight} ${Math.max(10, size)}px system-ui, sans-serif`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(value, x, y)
  context.restore()
}

const centerX = (rect: Rect): number => rect.x + rect.width / 2
const centerY = (rect: Rect): number => rect.y + rect.height / 2

const drawButton = (
  context: Canvas2D,
  rect: Rect,
  label: string,
  fill = COLORS.primary,
): void => {
  fillRounded(context, rect, Math.min(18, rect.height / 2), fill)
  text(context, label, centerX(rect), centerY(rect), Math.min(20, rect.height * 0.38), COLORS.paper, 700)
}

const drawToggle = (
  context: Canvas2D,
  rect: Rect,
  label: string,
  enabled: boolean,
): void => {
  fillRounded(context, rect, 14, '#f2f5fa', '#d7deea')
  context.save()
  context.fillStyle = COLORS.ink
  context.font = `600 ${Math.max(12, rect.height * 0.3)}px system-ui, sans-serif`
  context.textAlign = 'left'
  context.textBaseline = 'middle'
  context.fillText(label, rect.x + 16, centerY(rect))
  context.restore()

  const track: Rect = {
    x: rect.x + rect.width - Math.min(58, rect.width * 0.23) - 12,
    y: centerY(rect) - Math.min(15, rect.height * 0.3),
    width: Math.min(58, rect.width * 0.23),
    height: Math.min(30, rect.height * 0.6),
  }
  fillRounded(context, track, track.height / 2, enabled ? COLORS.primary : COLORS.softBlue)
  context.save()
  context.fillStyle = COLORS.paper
  context.beginPath()
  const radius = Math.max(3, track.height / 2 - 3)
  context.arc(
    enabled ? track.x + track.width - track.height / 2 : track.x + track.height / 2,
    centerY(track),
    radius,
    0,
    Math.PI * 2,
  )
  context.fill()
  context.restore()
}

export class MiniGameRenderer {
  render(context: Canvas2D, view: MiniGameView): void {
    const { viewport } = view.layout
    context.clearRect(viewport.x, viewport.y, viewport.width, viewport.height)
    context.fillStyle = COLORS.background
    context.fillRect(viewport.x, viewport.y, viewport.width, viewport.height)

    if (view.screen === 'home') {
      this.drawHome(context, view)
    } else {
      this.drawPlaying(context, view)
    }

    if (view.gameOver) this.drawGameOver(context, view)
    if (view.settingsOpen) this.drawSettings(context, view)
    if (view.fatalError) this.drawFatalError(context, view)
  }

  private drawHome(context: Canvas2D, view: MiniGameView): void {
    const { homeCard, settingsButton, startButton } = view.layout
    fillRounded(context, homeCard, 30, COLORS.paper, '#ffffff')
    const titleY = homeCard.y + homeCard.height * 0.23
    text(context, '星光碰碰乐', centerX(homeCard), homeCard.y + homeCard.height * 0.1, 15, COLORS.primaryDark, 700)
    text(context, '气泡星星', centerX(homeCard), titleY, Math.min(38, homeCard.width * 0.12), COLORS.ink, 800)
    text(
      context,
      '移动位置，点击投放，同色同阶星星即可合成',
      centerX(homeCard),
      homeCard.y + homeCard.height * 0.42,
      Math.min(14, homeCard.width * 0.044),
      COLORS.muted,
      500,
    )
    text(
      context,
      `历史最高分  ${view.highScore}`,
      centerX(homeCard),
      homeCard.y + homeCard.height * 0.58,
      18,
      COLORS.ink,
      700,
    )
    drawButton(context, startButton, '开始游戏')
    fillRounded(context, settingsButton, settingsButton.height / 2, COLORS.paper, '#d7deea')
    text(context, '设置', centerX(settingsButton), centerY(settingsButton), Math.min(13, settingsButton.width * 0.28), COLORS.ink, 600)
  }

  private drawPlaying(context: Canvas2D, view: MiniGameView): void {
    const { board, score, pipe, settingsButton } = view.layout
    fillRounded(context, {
      x: board.x - 3,
      y: board.y - 3,
      width: board.width + 6,
      height: board.height + 6,
    }, 16, COLORS.boardFrame)

    if (view.snapshot && board.width > 0 && board.height > 0) {
      context.save()
      context.translate(board.x, board.y)
      context.scale(
        board.width / BUBBLE_STAR_DESIGN_WIDTH,
        board.height / BUBBLE_STAR_DESIGN_HEIGHT,
      )
      drawBubbleStarBoard(context, view.snapshot)
      context.restore()
    }

    fillRounded(context, score, 16, COLORS.paper)
    text(context, String(Math.max(view.score, view.highScore)), centerX(score), centerY(score), Math.min(28, score.height * 0.45), COLORS.ink, 800)

    fillRounded(context, pipe, 18, '#d9e8f7', '#ffffff')
    if (view.settings.showNext) {
      const radius = Math.max(0, Math.min(pipe.width, pipe.height) * 0.22)
      const starScale = radius / 24
      drawBubbleStar(context, centerX(pipe), centerY(pipe), view.nextStar, 0, 1, starScale)
    } else {
      text(context, '下一颗已隐藏', centerX(pipe), centerY(pipe), Math.min(13, pipe.height * 0.18), COLORS.muted, 600)
    }

    fillRounded(context, settingsButton, settingsButton.height / 2, COLORS.paper, '#d7deea')
    text(context, '设置', centerX(settingsButton), centerY(settingsButton), Math.min(13, settingsButton.width * 0.28), COLORS.ink, 600)
  }

  private drawOverlay(context: Canvas2D, view: MiniGameView): void {
    const { viewport } = view.layout
    context.fillStyle = COLORS.overlay
    context.fillRect(viewport.x, viewport.y, viewport.width, viewport.height)
  }

  private drawGameOver(context: Canvas2D, view: MiniGameView): void {
    this.drawOverlay(context, view)
    const { dialog, restartButton } = view.layout
    fillRounded(context, dialog, 26, COLORS.paper)
    text(context, '游戏结束', centerX(dialog), dialog.y + dialog.height * 0.2, 30, COLORS.ink, 800)
    text(context, `本局分数  ${view.score}`, centerX(dialog), dialog.y + dialog.height * 0.42, 19, COLORS.ink, 700)
    text(context, `最高纪录  ${view.highScore}`, centerX(dialog), dialog.y + dialog.height * 0.56, 19, COLORS.primaryDark, 700)
    drawButton(context, restartButton, '再玩一次')
  }

  private drawSettings(context: Canvas2D, view: MiniGameView): void {
    this.drawOverlay(context, view)
    const { dialog, closeButton, soundToggle, previewToggle } = view.layout
    fillRounded(context, dialog, 26, COLORS.paper)
    text(context, '设置', centerX(dialog), dialog.y + dialog.height * 0.18, 30, COLORS.ink, 800)
    fillRounded(context, closeButton, closeButton.height / 2, '#eef2f7')
    text(context, '×', centerX(closeButton), centerY(closeButton), 25, COLORS.ink, 500)
    drawToggle(context, soundToggle, '开启音效', view.settings.soundEnabled)
    drawToggle(context, previewToggle, '展示下一个', view.settings.showNext)
  }

  private drawFatalError(context: Canvas2D, view: MiniGameView): void {
    this.drawOverlay(context, view)
    const rect = view.layout.dialog
    fillRounded(context, rect, 26, COLORS.paper)
    text(context, '无法启动游戏', centerX(rect), rect.y + rect.height * 0.38, 27, COLORS.primaryDark, 800)
    text(context, view.fatalError ?? '', centerX(rect), rect.y + rect.height * 0.58, 16, COLORS.ink, 600)
  }
}
