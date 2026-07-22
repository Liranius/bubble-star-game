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
      'grid-template-rows: min-content minmax(0, 1fr)',
    )
    expect(styles).not.toContain('.star-preview[data-tier="3"]')
  })

  it('keeps the extreme placeholder visible in the phone HUD', () => {
    const phoneMedia = styles.match(/@media\s*\(max-width:\s*760px\)\s*\{([\s\S]*)\n\}/)?.[1]
    const modeLabelDeclarations = phoneMedia
      ?.match(/\.next-card--extreme\s+\.next-card__mode-label\s*\{([^}]*)\}/)?.[1]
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
