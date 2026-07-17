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
