import type { Canvas2D } from './canvas2d'
import type { StarKind } from './starConfig'
import { drawBubbleStar, drawBubbleStarEntity, drawBubbleStarGlow } from './starDrawing'

export interface BubbleStarPainter {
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

export const directBubbleStarPainter: BubbleStarPainter = {
  drawGlow: drawBubbleStarGlow,
  drawEntity: drawBubbleStarEntity,
  drawComplete: drawBubbleStar,
}
