import {
  BUBBLE_STAR_DESIGN_HEIGHT,
  BUBBLE_STAR_DESIGN_WIDTH,
} from '../game/BubbleStarEngine'

const EDGE_INSET = 8

export interface Rect {
  x: number
  y: number
  width: number
  height: number
}

export interface Point {
  x: number
  y: number
}

export interface MiniGameLayoutInput {
  width: number
  height: number
  pixelRatio: number
  safeArea: {
    left: number
    top: number
    right: number
    bottom: number
  }
  menuButton: {
    left: number
    top: number
    right: number
    bottom: number
  }
}

export interface MiniGameLayout {
  viewport: Rect
  safeContent: Rect
  hud: Rect
  board: Rect
  score: Rect
  pipe: Rect
  swapButton: Rect
  settingsButton: Rect
  homeCard: Rect
  startButton: Rect
  dialog: Rect
  closeButton: Rect
  soundToggle: Rect
  previewToggle: Rect
  restartButton: Rect
}

const centeredRect = (
  container: Rect,
  width: number,
  height: number,
): Rect => ({
  x: container.x + (container.width - width) / 2,
  y: container.y + (container.height - height) / 2,
  width,
  height,
})

const insetRect = (rect: Rect, inset: number): Rect => ({
  x: rect.x + inset,
  y: rect.y + inset,
  width: Math.max(0, rect.width - inset * 2),
  height: Math.max(0, rect.height - inset * 2),
})

export const calculateMiniGameLayout = (
  input: MiniGameLayoutInput,
): MiniGameLayout => {
  const viewport: Rect = { x: 0, y: 0, width: input.width, height: input.height }
  const safeLeft = Math.max(EDGE_INSET, input.safeArea.left + EDGE_INSET)
  const safeTop = Math.max(
    EDGE_INSET,
    Math.max(input.safeArea.top, input.menuButton.bottom) + EDGE_INSET,
  )
  const safeRight = Math.max(
    safeLeft,
    Math.min(input.width - EDGE_INSET, input.safeArea.right - EDGE_INSET),
  )
  const safeBottom = Math.max(
    safeTop,
    Math.min(input.height - EDGE_INSET, input.safeArea.bottom - EDGE_INSET),
  )
  const safeContent: Rect = {
    x: safeLeft,
    y: safeTop,
    width: safeRight - safeLeft,
    height: safeBottom - safeTop,
  }

  const uiScale = Math.max(0, Math.min(
    1,
    safeContent.width / 390,
    safeContent.height / 710,
  ))
  const controlSize = 44 * uiScale
  const pipeWidth = Math.min(safeContent.width, 124 * uiScale)
  const pipe: Rect = {
    x: safeContent.x + (safeContent.width - pipeWidth) / 2,
    y: safeContent.y,
    width: pipeWidth,
    height: 80 * uiScale,
  }
  const settingsButton: Rect = {
    x: safeContent.x + safeContent.width - controlSize,
    y: safeContent.y,
    width: controlSize,
    height: controlSize,
  }
  const score: Rect = {
    x: safeContent.x,
    y: safeContent.y,
    width: Math.max(0, pipe.x - safeContent.x - EDGE_INSET),
    height: controlSize,
  }
  const topControlBottom = Math.max(
    score.y + score.height,
    pipe.y + pipe.height,
    settingsButton.y + settingsButton.height,
  )
  const boardArea: Rect = {
    x: safeContent.x,
    y: Math.min(safeBottom, topControlBottom + EDGE_INSET),
    width: safeContent.width,
    height: Math.max(0, safeBottom - topControlBottom - EDGE_INSET),
  }
  const boardScale = Math.max(0, Math.min(
    boardArea.width / BUBBLE_STAR_DESIGN_WIDTH,
    boardArea.height / BUBBLE_STAR_DESIGN_HEIGHT,
  ))
  const board = centeredRect(
    boardArea,
    BUBBLE_STAR_DESIGN_WIDTH * boardScale,
    BUBBLE_STAR_DESIGN_HEIGHT * boardScale,
  )
  const hud: Rect = {
    x: safeContent.x,
    y: safeContent.y,
    width: safeContent.width,
    height: Math.max(0, board.y - safeContent.y),
  }

  const homeCard = centeredRect(
    safeContent,
    Math.min(safeContent.width, 320 * uiScale),
    Math.min(safeContent.height, 390 * uiScale),
  )
  const startButton: Rect = {
    x: homeCard.x + homeCard.width * 0.18,
    y: homeCard.y + homeCard.height * 0.76,
    width: homeCard.width * 0.64,
    height: Math.min(56 * uiScale, homeCard.height * 0.18),
  }

  const dialog = centeredRect(
    safeContent,
    Math.min(safeContent.width, 320 * uiScale),
    Math.min(safeContent.height, 350 * uiScale),
  )
  const dialogContent = insetRect(dialog, 20 * uiScale)
  const closeButton: Rect = {
    x: dialog.x + dialog.width - controlSize - 12 * uiScale,
    y: dialog.y + 12 * uiScale,
    width: controlSize,
    height: controlSize,
  }
  const toggleHeight = 52 * uiScale
  const soundToggle: Rect = {
    x: dialogContent.x,
    y: dialog.y + dialog.height * 0.34,
    width: dialogContent.width,
    height: toggleHeight,
  }
  const previewToggle: Rect = {
    x: dialogContent.x,
    y: dialog.y + dialog.height * 0.56,
    width: dialogContent.width,
    height: toggleHeight,
  }
  const restartButton: Rect = {
    x: dialog.x + dialog.width * 0.18,
    y: dialog.y + dialog.height * 0.76,
    width: dialog.width * 0.64,
    height: Math.min(56 * uiScale, dialog.height * 0.18),
  }

  return {
    viewport,
    safeContent,
    hud,
    board,
    score,
    pipe,
    swapButton: { ...pipe },
    settingsButton,
    homeCard,
    startButton,
    dialog,
    closeButton,
    soundToggle,
    previewToggle,
    restartButton,
  }
}

export const toBoardPoint = (
  layout: MiniGameLayout,
  point: Point,
): Point => {
  const mappedX = layout.board.width === 0
    ? 0
    : (point.x - layout.board.x) * BUBBLE_STAR_DESIGN_WIDTH / layout.board.width
  const mappedY = layout.board.height === 0
    ? 0
    : (point.y - layout.board.y) * BUBBLE_STAR_DESIGN_HEIGHT / layout.board.height
  return {
    x: Math.min(BUBBLE_STAR_DESIGN_WIDTH, Math.max(0, mappedX)),
    y: Math.min(BUBBLE_STAR_DESIGN_HEIGHT, Math.max(0, mappedY)),
  }
}

export const contains = (rect: Rect, point: Point): boolean =>
  point.x >= rect.x
  && point.x <= rect.x + rect.width
  && point.y >= rect.y
  && point.y <= rect.y + rect.height
