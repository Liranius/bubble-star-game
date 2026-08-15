import {
  directBubbleStarPainter,
  type BubbleStarPainter,
  type BubbleStarRenderItem,
} from '../game/BubbleStarPainter'
import {
  BUBBLE_STAR_DESIGN_HEIGHT,
  BUBBLE_STAR_DESIGN_WIDTH,
} from '../game/BubbleStarEngine'
import type { Canvas2D } from '../game/canvas2d'
import { STAR_COLORS, STAR_TIERS, type StarKind, type StarTier } from '../game/starConfig'
import {
  drawBubbleStarGlow,
  drawBubbleStarGlyph,
  drawBubbleStarShell,
} from '../game/starDrawing'

export interface BubbleAtlasCanvas {
  width: number
  height: number
  getContext(kind: '2d'): Canvas2D | null
}

interface SourceRectangle {
  x: number
  y: number
  width: number
  height: number
}

interface CacheEntry {
  glow: SourceRectangle
  complete: SourceRectangle
  size: number
}

interface SleepingStarSignature {
  id: number
  x: number
  y: number
  angle: number
  color: StarKind['color']
  tier: StarTier
}

const CACHE_PADDING = 8
const ATLAS_WIDTH = 690
const LAYER_HEIGHT = 310
const ATLAS_HEIGHT = LAYER_HEIGHT * 2

const clampPixelRatio = (value: number): number =>
  Number.isFinite(value) ? Math.min(3, Math.max(1, value)) : 1

const evenCellSize = (radius: number): number =>
  Math.ceil((2 * (radius * 1.12 + CACHE_PADDING)) / 2) * 2

const CELL_SIZES = new Map<StarTier, number>(
  STAR_TIERS.map(({ tier, radius }) => [tier, evenCellSize(radius)]),
)

const ROW_OFFSETS = new Map<StarTier, number>()
let nextRowOffset = 0
for (const { tier } of STAR_TIERS) {
  ROW_OFFSETS.set(tier, nextRowOffset)
  nextRowOffset += CELL_SIZES.get(tier)!
}

const cacheKey = ({ color, tier }: StarKind): string => `${color}:${tier}`

const backingRectangle = (
  x: number,
  y: number,
  size: number,
  pixelRatio: number,
): SourceRectangle => ({
  x: Math.round(x * pixelRatio),
  y: Math.round(y * pixelRatio),
  width: Math.round(size * pixelRatio),
  height: Math.round(size * pixelRatio),
})

export class CachedBubbleStarPainter implements BubbleStarPainter {
  readonly drawsCompleteStarsInOnePass = true

  private entries = new Map<string, CacheEntry>()
  private pixelRatio: number | null = null
  private usable = false
  private sleepingLayerContext: Canvas2D | null = null
  private sleepingLayerUsable = false
  private sleepingSignature: SleepingStarSignature[] = []

  constructor(
    private readonly canvas: BubbleAtlasCanvas,
    pixelRatio: number,
    private readonly sleepingLayerCanvas?: BubbleAtlasCanvas | null,
  ) {
    this.rebuild(pixelRatio)
  }

  rebuild(pixelRatio: number): boolean {
    const clampedPixelRatio = clampPixelRatio(pixelRatio)
    if (this.usable && this.pixelRatio === clampedPixelRatio) return true

    this.usable = false
    this.entries.clear()
    this.sleepingLayerContext = null
    this.sleepingLayerUsable = false
    this.sleepingSignature = []
    this.canvas.width = Math.round(ATLAS_WIDTH * clampedPixelRatio)
    this.canvas.height = Math.round(ATLAS_HEIGHT * clampedPixelRatio)

    try {
      const context = this.canvas.getContext('2d')
      if (!context) return false

      context.setTransform(clampedPixelRatio, 0, 0, clampedPixelRatio, 0, 0)
      const entries = new Map<string, CacheEntry>()

      for (const { tier } of STAR_TIERS) {
        const size = CELL_SIZES.get(tier)!
        const rowY = ROW_OFFSETS.get(tier)!

        for (const [colorIndex, { id: color }] of STAR_COLORS.entries()) {
          const x = colorIndex * size
          const star: StarKind = { color, tier }

          context.clearRect(x, rowY, size, size)
          drawBubbleStarGlow(context, x + size / 2, rowY + size / 2, star, 1, 1)

          const shellY = rowY + LAYER_HEIGHT
          context.clearRect(x, shellY, size, size)
          drawBubbleStarGlow(context, x + size / 2, shellY + size / 2, star, 1, 1)
          drawBubbleStarShell(context, x + size / 2, shellY + size / 2, star, 1, 1)
          drawBubbleStarGlyph(context, x + size / 2, shellY + size / 2, star, 0, 1, 1)

          entries.set(cacheKey(star), {
            glow: backingRectangle(x, rowY, size, clampedPixelRatio),
            complete: backingRectangle(x, shellY, size, clampedPixelRatio),
            size,
          })
        }
      }

      this.entries = entries
      this.pixelRatio = clampedPixelRatio
      this.usable = true
      this.prepareSleepingLayer(clampedPixelRatio)
      return true
    } catch {
      this.entries.clear()
      this.usable = false
      return false
    }
  }

  isUsable(): boolean {
    return this.usable
  }

  drawBoardStars(context: Canvas2D, stars: readonly BubbleStarRenderItem[]): void {
    if (!this.sleepingLayerUsable || !this.sleepingLayerContext || !this.sleepingLayerCanvas) {
      this.drawCompleteStars(context, stars)
      return
    }

    const sleeping: BubbleStarRenderItem[] = []
    const active: BubbleStarRenderItem[] = []
    for (const star of stars) {
      if (star.sleeping === true && star.renderScale === 1) sleeping.push(star)
      else active.push(star)
    }

    if (!this.matchesSleepingSignature(sleeping) && !this.rebuildSleepingLayer(sleeping)) {
      this.drawCompleteStars(context, stars)
      return
    }

    if (sleeping.length > 0) {
      if (!context.drawImage) {
        this.sleepingLayerUsable = false
        this.drawCompleteStars(context, stars)
        return
      }
      try {
        context.drawImage(
          this.sleepingLayerCanvas,
          0,
          0,
          this.sleepingLayerCanvas.width,
          this.sleepingLayerCanvas.height,
          0,
          0,
          BUBBLE_STAR_DESIGN_WIDTH,
          BUBBLE_STAR_DESIGN_HEIGHT,
        )
      } catch {
        this.sleepingLayerUsable = false
        this.drawCompleteStars(context, stars)
        return
      }
    }
    this.drawCompleteStars(context, active)
  }

  drawGlow(
    context: Canvas2D,
    x: number,
    y: number,
    star: StarKind,
    alpha = 1,
    scale = 1,
  ): void {
    const entry = this.entries.get(cacheKey(star))
    if (entry && this.drawLayer(context, entry, 'glow', x, y, alpha, scale)) return
    directBubbleStarPainter.drawGlow(context, x, y, star, alpha, scale)
  }

  drawEntity(
    context: Canvas2D,
    x: number,
    y: number,
    star: StarKind,
    angle: number,
    alpha = 1,
    scale = 1,
  ): void {
    directBubbleStarPainter.drawEntity(context, x, y, star, angle, alpha, scale)
  }

  drawComplete(
    context: Canvas2D,
    x: number,
    y: number,
    star: StarKind,
    angle: number,
    alpha = 1,
    scale = 1,
  ): void {
    const entry = this.entries.get(cacheKey(star))
    if (entry && this.drawLayer(context, entry, 'complete', x, y, alpha, scale, angle)) return
    directBubbleStarPainter.drawComplete(context, x, y, star, angle, alpha, scale)
  }

  private drawLayer(
    context: Canvas2D,
    entry: CacheEntry,
    layer: 'glow' | 'complete',
    x: number,
    y: number,
    alpha: number,
    scale: number,
    angle = 0,
  ): boolean {
    if (!this.usable) return false
    if (!context.drawImage) {
      this.usable = false
      return false
    }
    const source = layer === 'glow' ? entry.glow : entry.complete
    if (alpha === 1 && scale === 1 && angle === 0) {
      const previousAlpha = context.globalAlpha
      context.globalAlpha = 1
      try {
        context.drawImage(
          this.canvas,
          source.x,
          source.y,
          source.width,
          source.height,
          x - entry.size / 2,
          y - entry.size / 2,
          entry.size,
          entry.size,
        )
        return true
      } catch {
        this.usable = false
        return false
      } finally {
        context.globalAlpha = previousAlpha
      }
    }
    context.save()
    try {
      context.globalAlpha = alpha
      context.translate(x, y)
      context.scale(scale, scale)
      if (angle !== 0) context.rotate(angle)
      context.drawImage(
        this.canvas,
        source.x,
        source.y,
        source.width,
        source.height,
        -entry.size / 2,
        -entry.size / 2,
        entry.size,
        entry.size,
      )
      return true
    } catch {
      this.usable = false
      return false
    } finally {
      context.restore()
    }
  }

  private prepareSleepingLayer(pixelRatio: number): void {
    const canvas = this.sleepingLayerCanvas
    if (!canvas) return
    try {
      canvas.width = Math.round(BUBBLE_STAR_DESIGN_WIDTH * pixelRatio)
      canvas.height = Math.round(BUBBLE_STAR_DESIGN_HEIGHT * pixelRatio)
      const context = canvas.getContext('2d')
      if (!context) return
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
      this.sleepingLayerContext = context
      this.sleepingLayerUsable = true
    } catch {
      this.sleepingLayerContext = null
      this.sleepingLayerUsable = false
    }
  }

  private matchesSleepingSignature(stars: readonly BubbleStarRenderItem[]): boolean {
    if (stars.length !== this.sleepingSignature.length) return false
    return stars.every((star, index) => {
      const cached = this.sleepingSignature[index]
      return cached.id === star.id
        && cached.x === star.x
        && cached.y === star.y
        && cached.angle === star.angle
        && cached.color === star.star.color
        && cached.tier === star.star.tier
    })
  }

  private rebuildSleepingLayer(stars: readonly BubbleStarRenderItem[]): boolean {
    const context = this.sleepingLayerContext
    if (!context) return false
    try {
      context.clearRect(0, 0, BUBBLE_STAR_DESIGN_WIDTH, BUBBLE_STAR_DESIGN_HEIGHT)
      this.drawCompleteStars(context, stars)
      this.sleepingSignature = stars.map(star => ({
        id: star.id,
        x: star.x,
        y: star.y,
        angle: star.angle,
        color: star.star.color,
        tier: star.star.tier,
      }))
      return true
    } catch {
      this.sleepingLayerContext = null
      this.sleepingLayerUsable = false
      this.sleepingSignature = []
      return false
    }
  }

  private drawCompleteStars(
    context: Canvas2D,
    stars: readonly BubbleStarRenderItem[],
  ): void {
    for (const star of stars) {
      this.drawComplete(
        context,
        star.x,
        star.y,
        star.star,
        star.angle,
        1,
        star.renderScale,
      )
    }
  }
}
