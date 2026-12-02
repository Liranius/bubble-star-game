import { describe, expect, it } from 'vitest'
import { BUBBLE_STAR_UI_DESIGN } from './bubbleStarUiDesign'
import { bubbleStarCssVariables } from './bubbleStarCssVariables'
import * as cssVariablesModule from './bubbleStarCssVariables'

describe('bubbleStarCssVariables', () => {
  it('maps shared colors and geometry to stable CSS custom properties', () => {
    expect(bubbleStarCssVariables['--bubble-star-cream']).toBe(BUBBLE_STAR_UI_DESIGN.colors.cream)
    expect(bubbleStarCssVariables['--bubble-star-primary']).toBe(
      BUBBLE_STAR_UI_DESIGN.colors.primary,
    )
    expect(bubbleStarCssVariables['--bubble-star-home-radius']).toBe('32px')
    expect(bubbleStarCssVariables['--bubble-star-pipe-width']).toBe('124px')
    expect(bubbleStarCssVariables['--bubble-star-pipe-reveal-ms']).toBe('500ms')
  })

  it('publishes gradients, overlays, shadows, font, and responsive dimensions', () => {
    expect(bubbleStarCssVariables['--bubble-star-pipe-stem-background']).toContain(
      BUBBLE_STAR_UI_DESIGN.colors.pipeStemStops[1],
    )
    expect(bubbleStarCssVariables['--bubble-star-pipe-mouth-background']).toContain(
      BUBBLE_STAR_UI_DESIGN.colors.pipeMouthStops[2],
    )
    expect(bubbleStarCssVariables['--bubble-star-settings-background']).toContain(
      BUBBLE_STAR_UI_DESIGN.colors.settingsStops[0],
    )
    expect(bubbleStarCssVariables['--bubble-star-home-shadow']).toBe(
      `0 18px 0 ${BUBBLE_STAR_UI_DESIGN.shadow.raised}, 0 24px 44px ${BUBBLE_STAR_UI_DESIGN.shadow.deep}`,
    )
    expect(bubbleStarCssVariables['--bubble-star-game-over-overlay']).toBe(
      BUBBLE_STAR_UI_DESIGN.colors.gameOverOverlay,
    )
    expect(bubbleStarCssVariables['--bubble-star-font-family']).toBe(
      BUBBLE_STAR_UI_DESIGN.fontFamily,
    )
    expect(bubbleStarCssVariables['--bubble-star-game-max-width']).toBe('440px')
    expect(bubbleStarCssVariables['--bubble-star-dialog-max-width']).toBe('340px')
  })

  it('publishes every shared pipe, shell, and control dimension used by Web CSS', () => {
    expect(bubbleStarCssVariables['--bubble-star-min-page-width']).toBe('320px')
    expect(bubbleStarCssVariables['--bubble-star-app-max-width']).toBe('760px')
    expect(bubbleStarCssVariables['--bubble-star-pipe-visible-stem']).toBe('16px')
    expect(bubbleStarCssVariables['--bubble-star-pipe-half-width']).toBe('62px')
    expect(bubbleStarCssVariables['--bubble-star-pipe-stem-inset']).toBe('5px')
    expect(bubbleStarCssVariables['--bubble-star-pipe-stem-extension']).toBe('6px')
    expect(bubbleStarCssVariables['--bubble-star-hud-height']).toBe(
      `${BUBBLE_STAR_UI_DESIGN.layout.hudHeight}px`,
    )
    expect(bubbleStarCssVariables['--bubble-star-settings-button-height']).toBe('48px')
    expect(bubbleStarCssVariables['--bubble-star-dialog-header-control-size']).toBe('40px')
    expect(bubbleStarCssVariables['--bubble-star-icon-size']).toBe('20px')
    expect(bubbleStarCssVariables['--bubble-star-checkbox-size']).toBe('26px')
    expect(bubbleStarCssVariables['--bubble-star-start-min-width']).toBe('180px')
  })

  it('derives accent stops, border alphas, and shadow stacks from a supplied contract', () => {
    const createVariables = (
      cssVariablesModule as unknown as {
        createBubbleStarCssVariables?: (
          design: typeof BUBBLE_STAR_UI_DESIGN,
        ) => Readonly<Record<`--bubble-star-${string}`, string>>
      }
    ).createBubbleStarCssVariables
    expect(createVariables).toBeTypeOf('function')

    const customDesign = structuredClone(BUBBLE_STAR_UI_DESIGN)
    Object.assign(customDesign.background.accents[0], {
      color: 'rgba(1, 2, 3, 0.40)',
      solidStop: 0.17,
      transparentStop: 0.41,
    })
    Object.assign(customDesign.colors, {
      whiteBorder: 'rgba(4, 5, 6, 0.70)',
      subtleBorder: 'rgba(7, 8, 9, 0.11)',
    })
    Object.assign(customDesign.shadow, {
      raised: 'rgba(10, 11, 12, 0.15)',
      deep: 'rgba(13, 14, 15, 0.19)',
    })
    const variables = createVariables!(customDesign)

    expect(variables['--bubble-star-page-background']).toContain(
      'rgba(1, 2, 3, 0.40) 0 17%, transparent 41%',
    )
    expect(variables['--bubble-star-white-border']).toBe('rgba(4, 5, 6, 0.70)')
    expect(variables['--bubble-star-subtle-border']).toBe('rgba(7, 8, 9, 0.11)')
    expect(variables['--bubble-star-home-shadow']).toBe(
      '0 18px 0 rgba(10, 11, 12, 0.15), 0 24px 44px rgba(13, 14, 15, 0.19)',
    )
  })
})
