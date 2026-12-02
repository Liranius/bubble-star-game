import { BUBBLE_STAR_DESIGN_HEIGHT, BUBBLE_STAR_DESIGN_WIDTH } from '../game/BubbleStarEngine'
import type { Canvas2D } from '../game/canvas2d'
import { ITEM_REWARD_FLIGHT_MS, type ItemRewardFlight } from '../game/gameItems'
import type { Point, Rect } from './bubbleStarUiLayout'
import { drawMergeItemIcon } from './mergeItemIcon'

export function rewardFlightPosition(start: Point, target: Point, progress: number): Point {
  const t = Math.max(0, Math.min(1, progress))
  const apex = Math.max(0, Math.min(start.y, target.y) - 46)
  const ascent = Math.sqrt(start.y - apex)
  const descent = Math.sqrt(target.y - apex)
  // From the apex, vertical distance is proportional to time squared.
  return {
    x: start.x + (target.x - start.x) * t,
    y: apex + ((ascent + descent) * t - ascent) ** 2,
  }
}

export function drawItemRewardFlights(
  context: Canvas2D,
  flights: readonly ItemRewardFlight[],
  now: number,
  board: Rect,
  target: Point,
): void {
  if (board.width <= 0 || board.height <= 0) return
  for (const flight of flights) {
    const progress = (now - flight.bornAt) / ITEM_REWARD_FLIGHT_MS
    if (progress < 0 || progress > 1) continue
    const start = {
      x: board.x + (flight.x * board.width) / BUBBLE_STAR_DESIGN_WIDTH,
      y: board.y + (flight.y * board.height) / BUBBLE_STAR_DESIGN_HEIGHT,
    }
    const { x, y } = rewardFlightPosition(start, target, progress)
    context.save()
    context.fillStyle = '#def5ee'
    context.strokeStyle = '#fff'
    context.lineWidth = 2
    context.beginPath()
    context.arc(x, y, 15, 0, 2 * Math.PI)
    context.fill()
    context.stroke()
    drawMergeItemIcon(context, x - 13, y - 13, 26)
    context.restore()
  }
}
