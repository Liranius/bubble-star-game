import { describe, expect, it } from 'vitest'
import { BUBBLE_STAR_UI_DESIGN, GEAR_OUTLINE, SETTINGS_ICON_PATH } from './bubbleStarUiDesign'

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
  })

  it('defines one closed normalized gear outline for DOM and Canvas', () => {
    expect(SETTINGS_ICON_PATH).toBe('M12 3.5a2 2 0 0 1 1.9 1.38l.2.62a7 7 0 0 1 1.37.8l.64-.14a2 2 0 0 1 2.13.94l.5.86a2 2 0 0 1-.23 2.32l-.44.49a7 7 0 0 1 0 1.58l.44.49a2 2 0 0 1 .23 2.32l-.5.86a2 2 0 0 1-2.13.94l-.64-.14a7 7 0 0 1-1.37.8l-.2.62a2 2 0 0 1-1.9 1.38h-1a2 2 0 0 1-1.9-1.38l-.2-.62a7 7 0 0 1-1.37-.8l-.64.14a2 2 0 0 1-2.13-.94l-.5-.86a2 2 0 0 1 .23-2.32l.44-.49a7 7 0 0 1 0-1.58l-.44-.49a2 2 0 0 1-.23-2.32l.5-.86a2 2 0 0 1 2.13-.94l.64.14a7 7 0 0 1 1.37-.8l.2-.62A2 2 0 0 1 11 3.5h1Z')
    expect(GEAR_OUTLINE.length).toBeGreaterThanOrEqual(16)
    expect(GEAR_OUTLINE.every(point => point.x >= 0 && point.x <= 24)).toBe(true)
    expect(GEAR_OUTLINE.every(point => point.y >= 0 && point.y <= 24)).toBe(true)
  })
})
