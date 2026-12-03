import { getStarTier, type StarColor, type StarTier } from './starConfig'

interface Point {
  x: number
  y: number
}

type GlyphCommand =
  | readonly ['M' | 'L', number, number]
  | readonly ['C', number, number, number, number, number, number]
  | readonly ['Z']

interface GlyphLayer {
  path: readonly GlyphCommand[]
  fill?: string
  strokeWidth?: number
}

interface StarGlyph {
  name: string
  stroke: string
  tilt?: number
  layers: readonly GlyphLayer[]
}

const GLYPH_RADIUS = 28
export const GLYPH_STROKE_WIDTH = 2.9
const GLYPH_RADIUS_RATIOS = [0, 0.55, 0.63, 0.7] as const

export const getStarGlyphScale = (tier: StarTier) =>
  (getStarTier(tier).radius * GLYPH_RADIUS_RATIOS[tier]) / GLYPH_RADIUS

const alongEdge = (from: Point, to: Point, distance: number): Point => {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const fraction = distance / Math.hypot(dx, dy)
  return { x: from.x + dx * fraction, y: from.y + dy * fraction }
}

function roundedStar(
  tips: number,
  outerRadius: number,
  innerRadius: number,
  tipTrim: number,
  valleyTrim: number,
): GlyphLayer {
  const points = Array.from({ length: 2 * tips }, (_, index) => {
    const radius = index % 2 === 0 ? outerRadius : innerRadius
    const angle = -Math.PI / 2 + (index * Math.PI) / tips
    return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius }
  })

  const path: GlyphCommand[] = []
  for (const [index, corner] of points.entries()) {
    const trim = index % 2 === 0 ? tipTrim : valleyTrim
    const start = alongEdge(corner, points[(index + points.length - 1) % points.length], trim)
    const end = alongEdge(corner, points[(index + 1) % points.length], trim)
    path.push([index === 0 ? 'M' : 'L', start.x, start.y])
    // Express the quadratic around the corner as a cubic for both renderers.
    path.push([
      'C',
      (start.x + 2 * corner.x) / 3,
      (start.y + 2 * corner.y) / 3,
      (end.x + 2 * corner.x) / 3,
      (end.y + 2 * corner.y) / 3,
      end.x,
      end.y,
    ])
  }
  path.push(['Z'])
  return { path }
}

// Signed radii select the starting side and winding of each half ellipse.
const halfEllipse = (rx: number, ry: number, y: number): GlyphCommand[] => {
  const k = (4 / 3) * Math.tan(Math.PI / 8)
  return [
    ['C', rx, y + k * ry, k * rx, y + ry, 0, y + ry],
    ['C', -k * rx, y + ry, -rx, y + k * ry, -rx, y],
  ]
}

const planetRing = (part: 'full' | 'front'): GlyphLayer => ({
  fill: '#d9b8f4',
  strokeWidth: 2.4,
  // Draw a continuous ring behind the planet, then retrace only its near side.
  // The inner arc winds in reverse to leave the center transparent.
  path: [
    ['M', 33, 1],
    ...halfEllipse(33, 11.3, 1),
    ...(part === 'full' ? halfEllipse(-33, -11.3, 1) : []),
    ['M', -25.9, 1],
    ...halfEllipse(-25.9, 6.1, 1),
    ...(part === 'full' ? halfEllipse(25.9, -6.1, 1) : []),
  ],
})

export const STAR_GLYPHS: Record<StarColor, StarGlyph> = {
  coral: {
    name: '五角星',
    stroke: '#aa3446',
    layers: [roundedStar(5, 31, 13.7, 7.1, 2.6)],
  },
  gold: {
    name: '四芒星',
    stroke: '#936719',
    layers: [roundedStar(4, 32.5, 13.25, 6.6, 3.4)],
  },
  mint: {
    name: '四叶草',
    stroke: '#287558',
    layers: [
      {
        path: [
          ['M', -8.5, -8.5],
          ['C', -22, -32, 22, -32, 8.5, -8.5],
          ['C', 32, -22, 32, 22, 8.5, 8.5],
          ['C', 22, 32, -22, 32, -8.5, 8.5],
          ['C', -32, 22, -32, -22, -8.5, -8.5],
          ['Z'],
        ],
      },
    ],
  },
  sky: {
    name: '月牙',
    stroke: '#29659b',
    layers: [
      {
        path: [
          ['M', 2.3, -25.6],
          ['C', -13.3, -27.5, -26.5, -15.3, -26.7, 0.3],
          ['C', -26.9, 16, -15.1, 27.1, 0, 27],
          ['C', 12.3, 26.9, 21.7, 20.5, 25.7, 10.8],
          ['C', 26.8, 8.1, 24.2, 6.3, 22, 7.9],
          ['C', 14, 13.5, 4.6, 13, -2.6, 7.7],
          ['C', -11.3, 1.2, -12.4, -10.9, -5, -18.1],
          ['C', -2.9, -20.2, -0.4, -21.5, 2.8, -22.3],
          ['C', 4.8, -22.9, 4.7, -25.3, 2.3, -25.6],
          ['Z'],
        ],
      },
    ],
  },
  grape: {
    name: '星环行星',
    stroke: '#63448e',
    tilt: -0.37,
    layers: [
      planetRing('full'),
      {
        path: [
          ['M', 18.8, 0],
          ...halfEllipse(18.8, 18.8, 0),
          ...halfEllipse(-18.8, -18.8, 0),
          ['Z'],
        ],
      },
      planetRing('front'),
    ],
  },
}
