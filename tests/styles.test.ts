import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const styles = readFileSync('src/styles.css', 'utf8')

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const findBlock = (source: string, header: RegExp): string => {
  const match = header.exec(source)
  if (!match) throw new Error(`Missing CSS block matching ${header}`)

  const openingBrace = source.indexOf('{', match.index)
  let depth = 0

  for (let index = openingBrace; index < source.length; index += 1) {
    if (source[index] === '{') depth += 1
    if (source[index] === '}') depth -= 1
    if (depth === 0) return source.slice(openingBrace + 1, index)
  }

  throw new Error(`Unclosed CSS block matching ${header}`)
}

const rule = (selector: string, source = styles): string =>
  findBlock(source, new RegExp(`(?:^|\\n)\\s*${escapeRegExp(selector)}\\s*\\{`))

const compact = (value: string): string => value.replace(/\s+/g, ' ').trim()

const fallbackBlocks = (): string[] =>
  [...styles.matchAll(/@supports\s+not\s*\(\s*width\s*:\s*1cqw\s*\)\s*\{/g)].map((match) =>
    findBlock(styles.slice(match.index), /^@supports/),
  )

describe('container-query unit fallback', () => {
  it('binds both fallback rule blocks to the measured game-card width', () => {
    const fallbacks = fallbackBlocks()
    const desktop = compact(rule('.game-card', fallbacks[0]))
    const phone = compact(rule('.game-card', fallbacks[1]))

    expect(fallbacks).toHaveLength(2)
    expect(desktop).toContain(
      'width: min(100%, var(--game-card-fallback-width, var(--bubble-star-game-max-width)))',
    )
    expect(phone).toContain(
      'width: min(100%, var(--game-card-fallback-width, var(--bubble-star-game-max-width)))',
    )
    expect(fallbacks.join('\n')).not.toMatch(/\d+(?:\.\d+)?(?:d?vh)/)
    expect(fallbacks.join('\n')).not.toContain('max-block-size')
  })
})

describe('pipe preview styling', () => {
  it('uses a physical-top stem and a shared cutout-aware mouth', () => {
    const stem = compact(rule('.pipe-preview__stem'))
    const mouth = compact(rule('.pipe-preview__mouth'))

    expect(stem).toContain('top: 0')
    expect(stem).toContain(
      'height: calc(var(--pipe-mouth-top) + var(--bubble-star-pipe-stem-extension))',
    )
    expect(stem).toContain('width: var(--bubble-star-pipe-stem-width)')
    expect(mouth).toContain('top: var(--pipe-mouth-top)')
    expect(mouth).toContain('width: var(--bubble-star-pipe-width)')
    expect(mouth).not.toContain('box-shadow')
    expect(mouth).not.toContain('inset')
  })

  it('sizes, offsets, and reveals the ball from component variables', () => {
    const ball = compact(rule('.pipe-preview__ball'))
    const revealing = compact(rule('.pipe-preview__ball--revealing'))

    expect(ball).toContain('top: calc(var(--pipe-mouth-bottom) - var(--preview-ball-offset))')
    expect(ball).toContain('width: var(--preview-ball-size)')
    expect(ball).toContain('height: var(--preview-ball-size)')
    expect(revealing).toContain(
      'animation: pipe-preview-reveal var(--bubble-star-pipe-reveal-ms) linear both',
    )
  })

  it('hides the ball while keeping the empty pipe', () => {
    expect(compact(rule('.pipe-preview--empty .pipe-preview__ball'))).toContain(
      'visibility: hidden',
    )
  })
})

describe('responsive interface polish', () => {
  it('keeps shared palette literals and mini-game switches out of Web CSS', () => {
    expect(styles).not.toMatch(/#(?:7161d9|ffd166|eef3ff)\b/i)
    expect(styles).not.toContain('.settings-switch')
    expect(rule('.intro-screen')).toContain('var(--bubble-star-home-shadow)')
    expect(rule('.game-card')).toContain('var(--bubble-star-game-shadow)')
    expect(rule('.settings-option')).toContain('var(--bubble-star-option-radius)')
    expect(rule('.game-over-dialog')).toContain('var(--bubble-star-dialog-radius)')
  })

  it('keeps one compact settings action and 20px SVG on phones', () => {
    const compactPhone = findBlock(styles, /@media\s*\(\s*max-width\s*:\s*420px\s*\)/)

    expect(compact(rule('.settings-button svg', compactPhone))).toContain(
      'width: var(--bubble-star-icon-size)',
    )
    expect(compact(rule('.settings-button svg', compactPhone))).toContain(
      'height: var(--bubble-star-icon-size)',
    )
  })

  it('styles native setting checkboxes without removing focus visibility', () => {
    expect(rule('.settings-option input:focus-visible + .settings-option__check')).toContain(
      'outline',
    )
    expect(rule('.settings-option__check')).toContain('border')
  })

  it('keeps existing home interfaces and removes all legacy HUD selectors', () => {
    expect(rule('.intro-screen__options')).toContain('display')
    expect(rule('.intro-screen__record')).toContain('margin')
    expect(rule('.settings-button')).toContain('display')
    expect(rule('.hud-score')).toContain('position')
    expect(rule('.pipe-preview__swap')).toContain('position')
    expect(rule('.hud-settings-button')).toContain('position')
    expect(styles).not.toContain('.score-card')
    expect(styles).not.toContain('.next-card')
    expect(styles).not.toContain('.star-preview')
    expect(styles).not.toContain('.hud-action-button')
  })

  it('keeps the playing shell clipped, dynamically sized, and cutout-aware', () => {
    const playing = compact(rule('.page-shell--playing'))
    const gameSlot = compact(rule('.game-slot'))
    const mobile = findBlock(styles, /@media\s*\(\s*max-width\s*:\s*760px\s*\)/)
    const mobilePlaying = compact(rule('.page-shell--playing', mobile))

    expect(playing).toContain('overflow: hidden')
    expect(playing).toContain('--hud-height: calc(var(--safe-top) + var(--bubble-star-hud-height))')
    expect(gameSlot).toContain('container-type: size')
    expect(mobilePlaying).toContain('padding-bottom: max(8px, env(safe-area-inset-bottom))')
  })
})
