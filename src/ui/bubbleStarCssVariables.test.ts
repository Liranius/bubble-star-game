import { describe, expect, it } from 'vitest'
import { BUBBLE_STAR_UI_DESIGN } from './bubbleStarUiDesign'
import { bubbleStarCssVariables } from './bubbleStarCssVariables'

describe('bubbleStarCssVariables', () => {
  it('maps shared colors and geometry to stable CSS custom properties', () => {
    expect(bubbleStarCssVariables['--bubble-star-cream'])
      .toBe(BUBBLE_STAR_UI_DESIGN.colors.cream)
    expect(bubbleStarCssVariables['--bubble-star-primary'])
      .toBe(BUBBLE_STAR_UI_DESIGN.colors.primary)
    expect(bubbleStarCssVariables['--bubble-star-home-radius']).toBe('32px')
    expect(bubbleStarCssVariables['--bubble-star-pipe-width']).toBe('124px')
    expect(bubbleStarCssVariables['--bubble-star-pipe-reveal-ms']).toBe('500ms')
  })

  it('publishes gradients, overlays, shadows, font, and responsive dimensions', () => {
    expect(bubbleStarCssVariables['--bubble-star-pipe-stem-background'])
      .toContain(BUBBLE_STAR_UI_DESIGN.colors.pipeStemStops[1])
    expect(bubbleStarCssVariables['--bubble-star-pipe-mouth-background'])
      .toContain(BUBBLE_STAR_UI_DESIGN.colors.pipeMouthStops[2])
    expect(bubbleStarCssVariables['--bubble-star-settings-background'])
      .toContain(BUBBLE_STAR_UI_DESIGN.colors.settingsStops[0])
    expect(bubbleStarCssVariables['--bubble-star-home-shadow'])
      .toBe('0 18px 0 rgb(40 51 95 / 14%), 0 24px 44px rgb(40 51 95 / 18%)')
    expect(bubbleStarCssVariables['--bubble-star-game-over-overlay'])
      .toBe(BUBBLE_STAR_UI_DESIGN.colors.gameOverOverlay)
    expect(bubbleStarCssVariables['--bubble-star-font-family'])
      .toBe(BUBBLE_STAR_UI_DESIGN.fontFamily)
    expect(bubbleStarCssVariables['--bubble-star-game-max-width']).toBe('440px')
    expect(bubbleStarCssVariables['--bubble-star-dialog-max-width']).toBe('340px')
  })
})
