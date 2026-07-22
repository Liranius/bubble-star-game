import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const styles = readFileSync('src/styles.css', 'utf8')

describe('container-query unit fallback', () => {
  it('derives desktop and phone card widths from usable viewport height', () => {
    expect(styles).toContain('@supports')
    const fallbackDeclarations = [
      ...styles.matchAll(
        /@supports\s+not\s*\(\s*width\s*:\s*1cqw\s*\)\s*\{\s*\.game-card\s*\{([^}]*)\}\s*\}/g,
      ),
    ].map((match) => match[1].replace(/\s+/g, ' ').trim())

    expect(fallbackDeclarations).toHaveLength(2)
    expect(fallbackDeclarations[0]).toContain(
      'width: min(100%, calc(65.625vh - 15.5px), 440px)',
    )
    expect(fallbackDeclarations[1]).toContain(
      'calc(65.625vh - 49.0625px - env(safe-area-inset-top) - env(safe-area-inset-bottom))',
    )
    expect(fallbackDeclarations.join('\n')).not.toContain('max-height')
  })
})

describe('next-star preview sizing', () => {
  it('uses one maximum size and shrinks within the phone card drawing row', () => {
    const previewDeclarations = [
      ...styles.matchAll(/\.star-preview\s*\{([^}]*)\}/g),
    ].map((match) => match[1].replace(/\s+/g, ' ').trim())
    const nextCardDeclarations = [
      ...styles.matchAll(/\.next-card\s*\{([^}]*)\}/g),
    ].map((match) => match[1].replace(/\s+/g, ' ').trim())

    expect(previewDeclarations).toHaveLength(2)
    expect(previewDeclarations[0]).toContain('width: 46px')
    expect(previewDeclarations[1]).toContain('width: auto')
    expect(previewDeclarations[1]).toContain('height: 100%')
    expect(previewDeclarations[1]).toContain('max-width: 100%')
    expect(previewDeclarations[1]).toContain('max-height: 100%')
    expect(nextCardDeclarations.at(-1)).toContain(
      'grid-template-rows: minmax(0, 1fr)',
    )
    expect(styles).not.toContain('.star-preview[data-tier="3"]')
  })

  it('keeps the hidden-preview placeholder visible in the phone HUD', () => {
    const phoneMedia = styles.match(/@media\s*\(max-width:\s*760px\)\s*\{([\s\S]*)\n\}/)?.[1]
    const modeLabelDeclarations = phoneMedia
      ?.match(/\.next-card--hidden\s+strong\s*\{([^}]*)\}/)?.[1]
      .replace(/\s+/g, ' ')
      .trim()

    expect(modeLabelDeclarations).toBeDefined()
    expect(modeLabelDeclarations!).toContain('position: static')
    expect(modeLabelDeclarations!).toContain('width: auto')
    expect(modeLabelDeclarations!).toContain('height: auto')
    expect(modeLabelDeclarations!).toContain('overflow: visible')
    expect(modeLabelDeclarations!).toContain('clip-path: none')
  })
})

describe('responsive interface polish', () => {
  it('keeps the next preview visual and label side by side', () => {
    const swapDeclarations = styles
      .match(/\.next-card--swap\s*\{([^}]*)\}/)?.[1]
      .replace(/\s+/g, ' ')
      .trim()

    expect(swapDeclarations).toBeDefined()
    expect(swapDeclarations!).toContain('display: grid')
    expect(swapDeclarations!).toContain('grid-template-columns: auto minmax(0, 1fr)')
  })

  it('keeps one compact settings action and 20px SVG on phones', () => {
    const mobile = styles.match(/@media\s*\(max-width:\s*420px\)\s*\{([\s\S]*)\n\}/)?.[1] ?? ''

    expect(mobile).toMatch(/\.settings-button svg\s*\{[^}]*width:\s*20px[^}]*height:\s*20px/s)
  })

  it('styles native setting checkboxes without removing focus visibility', () => {
    expect(styles).toMatch(/\.settings-option input:focus-visible/)
    expect(styles).toMatch(/\.settings-option__check/)
  })

  it('styles every interface introduced by the roadmap work', () => {
    expect(styles).toContain('.intro-screen__options')
    expect(styles).toContain('.intro-screen__record')
    expect(styles).toContain('.score-card--single')
    expect(styles).toContain('.settings-button')
    expect(styles).toContain('.next-card--swap')
    expect(styles).toContain('.next-card--hidden')
  })

  it('keeps the preview badge compact and inside its card', () => {
    const badge = styles.match(/\.star-preview__tier\s*\{([^}]*)\}/)?.[1] ?? ''

    expect(badge).toContain('min-width: 18px')
    expect(badge).toContain('padding: 1px 3px')
    expect(badge).toContain('font-size: 0.56rem')
    expect(badge).toContain('top: 0')
    expect(badge).toContain('right: 0')
  })

  it('uses a three-column phone HUD and keeps its settings action usable', () => {
    const phoneMedia = styles.match(/@media\s*\(max-width:\s*760px\)\s*\{([\s\S]*)\n\}/)?.[1] ?? ''
    const gameHud = phoneMedia.match(/\.game-hud\s*\{([^}]*)\}/)?.[1] ?? ''
    const hudActionButton = phoneMedia.match(/\.hud-action-button\s*\{([^}]*)\}/)?.[1] ?? ''
    const hudActionIcon = phoneMedia.match(/\.hud-action-button\s+svg\s*\{([^}]*)\}/)?.[1] ?? ''

    expect(gameHud).toContain('grid-template-columns: repeat(3, minmax(0, 1fr))')
    expect(hudActionButton).toContain('min-width: 26px')
    expect(hudActionButton).toContain('min-height: 26px')
    expect(hudActionIcon).toContain('width: 20px')
    expect(hudActionIcon).toContain('height: 20px')
  })

  it('keeps the playing shell clipped and the canvas at the 420 / 640 ratio', () => {
    const playingShell = styles.match(/\.page-shell--playing\s*\{([^}]*)\}/)?.[1] ?? ''

    expect(playingShell).toContain('overflow: hidden')
    expect(styles).toContain('aspect-ratio: 420 / 640')
    expect(styles).toContain(
      'calc(65.625vh - 49.0625px - env(safe-area-inset-top) - env(safe-area-inset-bottom))',
    )
  })
})
