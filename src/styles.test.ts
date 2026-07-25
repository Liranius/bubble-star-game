import { afterEach, describe, expect, it } from 'vitest'
import styles from './styles.css?raw'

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

const rule = (selector: string, source = styles): string => findBlock(
  source,
  new RegExp(`(?:^|\\n)\\s*${escapeRegExp(selector)}\\s*\\{`),
)

const optionalRule = (selector: string, source = styles): string => {
  try {
    return rule(selector, source)
  } catch {
    return ''
  }
}

const compact = (value: string): string => value.replace(/\s+/g, ' ').trim()

const mountStyles = (markup: string): void => {
  const style = document.createElement('style')
  style.dataset.testStyles = 'true'
  style.textContent = styles
  document.head.append(style)
  document.body.innerHTML = markup
}

afterEach(() => {
  document.head.querySelectorAll('[data-test-styles="true"]').forEach((style) => style.remove())
  document.body.replaceChildren()
})

describe('playing layout styles', () => {
  it('keeps the HUD grid item out of the canvas hit-testing stack', () => {
    mountStyles('<div class="hud-region"></div>')
    const hudRegion = document.querySelector<HTMLElement>('.hud-region')

    expect(hudRegion).not.toBeNull()
    expect(getComputedStyle(hudRegion!).zIndex).toBe('auto')
  })

  it('overrides the body and playing shell with the dynamic visible viewport', () => {
    const body = compact(rule('body'))
    const dynamicBody = compact(optionalRule(
      'body',
      findBlock(styles, /@supports\s*\(\s*min-height\s*:\s*100dvh\s*\)/),
    ))
    const dynamicPlaying = compact(rule(
      '.page-shell--playing',
      findBlock(styles, /@supports\s*\(\s*height\s*:\s*100dvh\s*\)/),
    ))

    expect(body).toContain('min-height: 100vh')
    expect(dynamicBody).toContain('min-height: 100dvh')
    expect(dynamicPlaying).toContain('height: 100dvh')
  })

  it('provides compact pipe geometry before gated safe-area enhancement', () => {
    const playing = compact(rule('.page-shell--playing'))
    const safeAreaSupport = findBlock(
      styles,
      /@supports\s*\(\s*top\s*:\s*max\(\s*0px\s*,\s*env\(\s*safe-area-inset-top\s*,\s*0px\s*\)\s*\)\s*\)/,
    )
    const enhancedPlaying = compact(rule('.page-shell--playing', safeAreaSupport))
    const stem = compact(rule('.pipe-preview__stem'))
    const mouth = compact(rule('.pipe-preview__mouth'))

    expect(playing).toContain('--safe-top: 0px')
    expect(playing).toContain('--pipe-mouth-top: 31px')
    expect(playing).toContain('--pipe-mouth-bottom: 50px')
    expect(playing).toContain('--hud-height: calc(var(--pipe-mouth-bottom) + 58px)')
    expect(playing).not.toContain('env(')
    expect(playing).not.toContain('max(')
    expect(enhancedPlaying).toContain('--safe-top: env(safe-area-inset-top, 0px)')
    expect(enhancedPlaying).toContain('--pipe-mouth-top: max(31px, calc(var(--safe-top) + 23px))')
    expect(enhancedPlaying).toContain('--pipe-mouth-bottom: calc(var(--pipe-mouth-top) + 19px)')
    expect(enhancedPlaying).toContain('--hud-height: calc(var(--pipe-mouth-bottom) + 58px)')
    expect(playing).toContain('padding: 0 16px 16px')
    expect(stem).toContain('top: 0')
    expect(mouth).toContain('top: var(--pipe-mouth-top)')
    expect(mouth).toContain('width: 124px')
  })

  it('occludes true-size bubbles behind one stable pipe', () => {
    const pipe = compact(rule('.pipe-preview'))
    const score = compact(rule('.hud-score'))
    const stem = compact(rule('.pipe-preview__stem'))
    const mouth = compact(rule('.pipe-preview__mouth'))
    const ball = compact(rule('.pipe-preview__ball'))

    expect(pipe).toContain('width: 124px')
    expect(score).toContain('width: calc(50% - 62px)')
    expect(ball).toContain('z-index: 3')
    expect(stem).toContain('z-index: 4')
    expect(stem).toContain('left: 5px')
    expect(stem).toContain('width: 114px')
    expect(mouth).toContain('z-index: 5')
    expect(mouth).toContain('width: 124px')
  })

  it('suppresses native HUD tap highlights without removing focus visibility', () => {
    const tappableHud = compact(rule(
      '.pipe-preview__swap,\n.hud-settings-button',
    ))
    const focus = compact(rule('button:focus-visible'))

    expect(tappableHud)
      .toContain('-webkit-tap-highlight-color: transparent')
    expect(focus).toContain('outline:')
  })

  it('binds the settings action below the safe cutout', () => {
    const button = compact(rule('.hud-settings-button'))

    expect(button).toContain('top: calc(var(--pipe-mouth-bottom) - 42px)')
    expect(button).toContain('width: 42px')
    expect(button).toContain('height: 42px')
  })

  it('binds the remaining-height grid to the size container and canvas ratio', () => {
    const appShell = compact(rule('.page-shell--playing .app-shell'))
    const gameSlot = compact(rule('.game-slot'))
    const canvas = compact(rule('.game-canvas,\n.game-canvas canvas'))

    expect(appShell).toContain('grid-template-columns: minmax(0, 1fr)')
    expect(appShell).toContain('grid-template-rows: var(--hud-height) minmax(0, 1fr)')
    expect(appShell).toContain('height: 100%')
    expect(appShell).not.toContain('minmax(180px, 220px)')
    expect(appShell).not.toContain('gap: 22px')
    expect(gameSlot).toContain('container-type: size')
    expect(canvas).toContain('aspect-ratio: 420 / 640')
  })

  it('binds mobile safe padding without restoring the obsolete fixed HUD row', () => {
    const mobile = findBlock(styles, /@media\s*\(\s*max-width\s*:\s*760px\s*\)/)
    const playing = compact(rule('.page-shell--playing', mobile))
    const appShell = compact(rule('.page-shell--playing .app-shell', mobile))

    expect(playing).toContain('padding-top: 0')
    expect(playing).toContain('padding-bottom: max(8px, env(safe-area-inset-bottom))')
    expect(appShell).toContain('width: 100%')
    expect(appShell).not.toContain('grid-template-rows: 56px')
    expect(appShell).not.toContain('gap: 8px')
  })
})
