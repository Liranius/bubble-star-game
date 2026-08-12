import { describe, expect, it } from 'vitest'
import { BUBBLE_STAR_UI_DESIGN, GEAR_OUTLINE, SETTINGS_ICON_PATH } from './bubbleStarUiDesign'

const pointKey = ({ x, y }: { x: number; y: number }) => `${x},${y}`

describe('BUBBLE_STAR_UI_DESIGN', () => {
  it('preserves the current PWA palette and geometry', () => {
    expect(BUBBLE_STAR_UI_DESIGN.colors).toEqual(expect.objectContaining({
      cream: '#eef3ff',
      paper: '#fbfcff',
      ink: '#28335f',
      primary: '#7161d9',
      primaryDark: '#5747bd',
      warmYellow: '#ffd166',
      softBlue: '#7dd3fc',
      gameOverOverlay: 'rgba(49, 87, 44, 0.72)',
      modalOverlay: 'rgba(40, 51, 95, 0.76)',
    }))
    expect(BUBBLE_STAR_UI_DESIGN.control.minimumHitSize).toBe(44)
    expect(BUBBLE_STAR_UI_DESIGN.game.designWidth).toBe(420)
    expect(BUBBLE_STAR_UI_DESIGN.game.designHeight).toBe(640)
    expect(BUBBLE_STAR_UI_DESIGN.animation.pipeRevealMs).toBe(500)
    expect(BUBBLE_STAR_UI_DESIGN.layout.pipeVisibleHeight).toBe(35)
  })

  it('publishes capsule-aware HUD spacing', () => {
    expect(BUBBLE_STAR_UI_DESIGN.layout.capsuleGap).toBe(8)
    expect(BUBBLE_STAR_UI_DESIGN.layout.minimumScoreWidth).toBe(44)
  })

  it('publishes the compact settings-dialog geometry', () => {
    expect(BUBBLE_STAR_UI_DESIGN.layout.settingsDialogHeight).toBe(224)
    expect(BUBBLE_STAR_UI_DESIGN.layout.settingsOptionGap).toBe(10)
    expect(BUBBLE_STAR_UI_DESIGN.layout.settingsHeaderHeight).toBe(44)
    expect(BUBBLE_STAR_UI_DESIGN.layout.settingsHeaderGap).toBe(18)
    expect(BUBBLE_STAR_UI_DESIGN.layout.settingsDialogPadding).toBe(20)
  })

  it('defines one closed normalized gear outline for DOM and Canvas', () => {
    expect(SETTINGS_ICON_PATH).toBe('M12 3.5a2 2 0 0 1 1.9 1.38l.2.62a7 7 0 0 1 1.37.8l.64-.14a2 2 0 0 1 2.13.94l.5.86a2 2 0 0 1-.23 2.32l-.44.49a7 7 0 0 1 0 1.58l.44.49a2 2 0 0 1 .23 2.32l-.5.86a2 2 0 0 1-2.13.94l-.64-.14a7 7 0 0 1-1.37.8l-.2.62a2 2 0 0 1-1.9 1.38h-1a2 2 0 0 1-1.9-1.38l-.2-.62a7 7 0 0 1-1.37-.8l-.64.14a2 2 0 0 1-2.13-.94l-.5-.86a2 2 0 0 1 .23-2.32l.44-.49a7 7 0 0 1 0-1.58l-.44-.49a2 2 0 0 1-.23-2.32l.5-.86a2 2 0 0 1 2.13-.94l.64.14a7 7 0 0 1 1.37-.8l.2-.62A2 2 0 0 1 11 3.5h1Z')
    expect(GEAR_OUTLINE.length).toBeGreaterThanOrEqual(16)
    expect(GEAR_OUTLINE.every(point => point.x >= 0 && point.x <= 24)).toBe(true)
    expect(GEAR_OUTLINE.every(point => point.y >= 0 && point.y <= 24)).toBe(true)

    const original = new Set(GEAR_OUTLINE.map(pointKey))
    const quarterTurn = new Set(GEAR_OUTLINE.map(({ x, y }) => pointKey({
      x: 24 - y,
      y: x,
    })))

    expect(quarterTurn).toEqual(original)
    expect(GEAR_OUTLINE).toEqual(expect.arrayContaining([
      { x: 22, y: 10 },
      { x: 22, y: 14 },
      { x: 2, y: 10 },
      { x: 2, y: 14 },
    ]))
  })

  it('owns cross-renderer accents, translucent borders, and shadow colors', () => {
    const design = BUBBLE_STAR_UI_DESIGN as typeof BUBBLE_STAR_UI_DESIGN & {
      background?: { accents: unknown }
      shadow?: unknown
    }
    expect(design.background?.accents).toEqual([
      {
        centerX: 0.12,
        centerY: 0.16,
        color: 'rgba(125, 211, 252, 0.34)',
        solidStop: 0.11,
        transparentStop: 0.32,
      },
      {
        centerX: 0.88,
        centerY: 0.82,
        color: 'rgba(167, 121, 233, 0.30)',
        solidStop: 0.12,
        transparentStop: 0.34,
      },
    ])
    expect(BUBBLE_STAR_UI_DESIGN.colors).toEqual(expect.objectContaining({
      whiteBorder: 'rgba(255, 255, 255, 0.75)',
      starBorder: 'rgba(255, 255, 255, 0.90)',
      subtleBorder: 'rgba(40, 51, 95, 0.10)',
    }))
    expect(design.shadow).toEqual({
      light: 'rgba(40, 51, 95, 0.12)',
      raised: 'rgba(40, 51, 95, 0.14)',
      deep: 'rgba(40, 51, 95, 0.18)',
      control: 'rgba(40, 51, 95, 0.16)',
      dialog: 'rgba(0, 0, 0, 0.18)',
      restart: '#bd4a3d',
    })
  })
})
