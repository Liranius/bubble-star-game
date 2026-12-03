import { describe, expect, it } from 'vitest'
import { BUBBLE_STAR_UI_DESIGN, SETTINGS_ICON_PATH } from './bubbleStarUiDesign'

describe('BUBBLE_STAR_UI_DESIGN', () => {
  it('preserves the current PWA palette and geometry', () => {
    expect(BUBBLE_STAR_UI_DESIGN.colors).toEqual(
      expect.objectContaining({
        cream: '#eef3ff',
        paper: '#fbfcff',
        ink: '#28335f',
        primary: '#7161d9',
        primaryDark: '#5747bd',
        warmYellow: '#ffd166',
        softBlue: '#7dd3fc',
        gameOverOverlay: 'rgba(49, 87, 44, 0.72)',
        modalOverlay: 'rgba(40, 51, 95, 0.76)',
      }),
    )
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
    expect(BUBBLE_STAR_UI_DESIGN.layout.settingsDialogHeight).toBe(286)
    expect(BUBBLE_STAR_UI_DESIGN.layout.settingsOptionGap).toBe(10)
    expect(BUBBLE_STAR_UI_DESIGN.layout.settingsHeaderHeight).toBe(44)
    expect(BUBBLE_STAR_UI_DESIGN.layout.settingsHeaderGap).toBe(18)
    expect(BUBBLE_STAR_UI_DESIGN.layout.settingsDialogPadding).toBe(20)
  })

  it('defines one settings icon geometry contract for DOM and Canvas', () => {
    expect(SETTINGS_ICON_PATH).toMatch(/^M12 3\.5/)
    expect(BUBBLE_STAR_UI_DESIGN.settingsIcon).toEqual({
      viewBoxSize: 24,
      strokeWidth: 1.8,
      centerX: 11.5,
      centerY: 11.56,
      centerRadius: 2.5,
    })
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
    expect(BUBBLE_STAR_UI_DESIGN.colors).toEqual(
      expect.objectContaining({
        whiteBorder: 'rgba(255, 255, 255, 0.75)',
        starBorder: 'rgba(255, 255, 255, 0.90)',
        subtleBorder: 'rgba(40, 51, 95, 0.10)',
      }),
    )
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
