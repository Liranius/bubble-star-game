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
      'calc(65.625vh - var(--hud-height) - 16px + 5.5px)',
    )
    expect(fallbackDeclarations[1]).toContain(
      'calc(65.625vh - var(--hud-height) - max(8px, env(safe-area-inset-bottom)) + 3.4375px)',
    )
    expect(fallbackDeclarations.join('\n')).not.toContain('max-height')
  })
})

describe('pipe preview styling', () => {
  it('uses a 70px pipe and mouth without an exit shadow or indentation', () => {
    const pipe = styles
      .match(/\.pipe-preview\s*\{([^}]*)\}/)?.[1]
      .replace(/\s+/g, ' ')
      .trim() ?? ''
    const mouth = styles
      .match(/\.pipe-preview__mouth\s*\{([^}]*)\}/)?.[1]
      .replace(/\s+/g, ' ')
      .trim() ?? ''

    expect(pipe).toContain('width: 70px')
    expect(mouth).toContain('width: 70px')
    expect(mouth).not.toContain('box-shadow')
    expect(mouth).not.toContain('inset')
  })

  it('sizes, offsets, and reveals the ball from component variables', () => {
    const ball = styles
      .match(/\.pipe-preview__ball\s*\{([^}]*)\}/)?.[1]
      .replace(/\s+/g, ' ')
      .trim() ?? ''
    const revealing = styles
      .match(/\.pipe-preview__ball--revealing\s*\{([^}]*)\}/)?.[1]
      .replace(/\s+/g, ' ')
      .trim() ?? ''

    expect(ball).toContain('top: calc(var(--pipe-mouth-bottom) - var(--preview-ball-offset))')
    expect(ball).toContain('width: var(--preview-ball-size)')
    expect(ball).toContain('height: var(--preview-ball-size)')
    expect(revealing).toContain('animation: pipe-preview-reveal 0.5s linear both')
  })

  it('hides the ball while keeping the empty pipe', () => {
    const empty = styles
      .match(/\.pipe-preview--empty \.pipe-preview__ball\s*\{([^}]*)\}/)?.[1]
      .replace(/\s+/g, ' ')
      .trim() ?? ''

    expect(empty).toContain('visibility: hidden')
  })
})

describe('responsive interface polish', () => {
  it('keeps a 42px HUD settings action with a 25px icon', () => {
    const button = styles
      .match(/\.hud-settings-button\s*\{([^}]*)\}/)?.[1]
      .replace(/\s+/g, ' ')
      .trim() ?? ''
    const icon = styles
      .match(/\.hud-settings-button svg\s*\{([^}]*)\}/)?.[1]
      .replace(/\s+/g, ' ')
      .trim() ?? ''

    expect(button).toContain('width: 42px')
    expect(button).toContain('height: 42px')
    expect(icon).toContain('width: 25px')
    expect(icon).toContain('height: 25px')
  })

  it('keeps one compact settings action and 20px SVG on phones', () => {
    const mobile = styles.match(/@media\s*\(max-width:\s*420px\)\s*\{([\s\S]*)\n\}/)?.[1] ?? ''

    expect(mobile).toMatch(/\.settings-button svg\s*\{[^}]*width:\s*20px[^}]*height:\s*20px/s)
  })

  it('styles native setting checkboxes without removing focus visibility', () => {
    expect(styles).toMatch(/\.settings-option input:focus-visible/)
    expect(styles).toMatch(/\.settings-option__check/)
  })

  it('keeps existing home interfaces and adds the pipe HUD', () => {
    expect(styles).toContain('.intro-screen__options')
    expect(styles).toContain('.intro-screen__record')
    expect(styles).toContain('.settings-button')
    expect(styles).toContain('.hud-score')
    expect(styles).toContain('.pipe-preview__swap')
    expect(styles).toContain('.hud-settings-button')
  })

  it('removes all legacy HUD classes', () => {
    expect(styles).not.toContain('.score-card')
    expect(styles).not.toContain('.next-card')
    expect(styles).not.toContain('.star-preview')
    expect(styles).not.toContain('.hud-action-button')
  })

  it('keeps the playing shell clipped and the canvas at the 420 / 640 ratio', () => {
    const playingShell = styles.match(/\.page-shell--playing\s*\{([^}]*)\}/)?.[1] ?? ''

    expect(playingShell).toContain('overflow: hidden')
    expect(styles).toContain('aspect-ratio: 420 / 640')
    expect(styles).toContain(
      'calc(65.625vh - var(--hud-height) - max(8px, env(safe-area-inset-bottom)) + 3.4375px)',
    )
  })
})
