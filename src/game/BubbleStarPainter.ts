import type { Canvas2D } from './canvas2d'
import type { StarKind } from './starConfig'
import { drawBubbleStar, drawBubbleStarEntity, drawBubbleStarGlow } from './starDrawing'

export interface BubbleStarPainter {
  readonly drawsCompleteStarsInOnePass?: boolean
  drawBoardStars?(
    context: Canvas2D,
    stars: readonly BubbleStarRenderItem[],
  ): void
  drawGlow(
    context: Canvas2D,
    x: number,
    y: number,
    star: StarKind,
    alpha?: number,
    scale?: number,
  ): void
  drawEntity(
    context: Canvas2D,
    x: number,
    y: number,
    star: StarKind,
    angle: number,
    alpha?: number,
    scale?: number,
  ): void
  drawComplete(
    context: Canvas2D,
    x: number,
    y: number,
    star: StarKind,
    angle: number,
    alpha?: number,
    scale?: number,
  ): void
}

export interface BubbleStarRenderItem {
  id: number
  x: number
  y: number
  angle: number
  star: StarKind
  sleeping?: boolean
  renderScale: number
}

export const directBubbleStarPainter: BubbleStarPainter = {
  drawGlow: drawBubbleStarGlow,
  drawEntity: drawBubbleStarEntity,
  drawComplete: drawBubbleStar,
}
