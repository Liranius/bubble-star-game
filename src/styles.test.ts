import { describe, expect, it } from 'vitest'
import styles from './styles.css?raw'

describe('playing layout styles', () => {
  it('defines a physical-edge pipe and cutout-aware outlet', () => {
    expect(styles).toContain('--safe-top: env(safe-area-inset-top, 0px)')
    expect(styles).toContain('--pipe-mouth-top: max(31px, calc(var(--safe-top) + 23px))')
    expect(styles).toContain('padding-top: 0')
    expect(styles).toContain('width: 70px')
  })

  it('defines the square aligned settings action', () => {
    expect(styles).toContain('top: calc(var(--pipe-mouth-bottom) - 42px)')
    expect(styles).toContain('width: 42px')
    expect(styles).toContain('height: 42px')
  })

  it('sizes the game from the remaining container while keeping the canvas ratio', () => {
    expect(styles).toContain('grid-template-rows: var(--hud-height) minmax(0, 1fr)')
    expect(styles).toContain('aspect-ratio: 420 / 640')
  })
})
